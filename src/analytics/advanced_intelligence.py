"""Phase 5 advanced battery intelligence calculations built atop existing analytics & ML."""

from datetime import datetime
from math import isfinite
from statistics import pstdev
from typing import Any

from src.analytics.battery_analyzer import analyze_battery_condition
from src.analytics.telemetry_analytics import (
    compute_instantaneous_power_kw,
    compute_metric_summary,
    compute_soh_analytics,
    compute_telemetry_analytics,
)
from src.ml.predictor import forecast_vehicle_degradation


def _to_float(value: Any) -> float | None:
    if value is None:
        return None
    try:
        n = float(value)
    except (TypeError, ValueError):
        return None
    return n if isfinite(n) else None


def compute_range_and_efficiency(
    vehicle: Any,
    telemetry_records: list[Any],
    latest_health: Any,
) -> dict[str, Any]:
    """Compute available pack energy and explain missing range/efficiency telemetry."""
    latest_tel = telemetry_records[-1] if telemetry_records else None
    nominal_kwh = _to_float(getattr(vehicle, "battery_capacity_kwh", None))
    soh_pct = _to_float(getattr(latest_health, "soh_percentage", None))
    soc_pct = _to_float(getattr(latest_tel, "soc_percentage", None)) if latest_tel else None

    usable_kwh: float | None = None
    available_energy_kwh: float | None = None

    if nominal_kwh is not None:
        if soh_pct is not None:
            usable_kwh = round(nominal_kwh * (soh_pct / 100.0), 2)
        else:
            usable_kwh = round(nominal_kwh, 2)

        if soc_pct is not None:
            available_energy_kwh = round(usable_kwh * (soc_pct / 100.0), 2)

    powers = [
        compute_instantaneous_power_kw(
            getattr(rec, "voltage_v", None),
            getattr(rec, "current_a", None),
        )
        for rec in telemetry_records
    ]
    power_summary = compute_metric_summary(powers, digits=2)

    return {
        "nominal_capacity_kwh": nominal_kwh,
        "usable_capacity_kwh": usable_kwh,
        "available_energy_kwh": available_energy_kwh,
        "instantaneous_power_kw": power_summary["latest"],
        "power_summary_kw": power_summary,
        "range_estimation": {
            "available": False,
            "estimated_range_km": None,
            "energy_consumption_kwh_per_100km": None,
            "average_efficiency_km_per_kwh": None,
            "journey_energy_kwh": None,
            "reason": (
                "Distance/odometer, speed, and trip energy consumption telemetry are not "
                "recorded in battery_telemetry; driving range cannot be calculated reliably."
            ),
        },
        "missing_environmental_factors": [
            "Vehicle speed & traffic profile",
            "Road gradient / elevation",
            "Ambient temperature & HVAC power draw",
            "Vehicle payload",
            "Regenerative braking energy recovery",
        ],
        "assumptions": [
            "Available pack energy (kWh) = Nominal Capacity (kWh) × (SOH% / 100) × (SOC% / 100) when SOH and SOC are present.",
            "If SOH is unavailable, nominal capacity is used as upper bound.",
            "Estimated range is intentionally withheld until valid distance/consumption sensors are available.",
        ],
    }


def _classify_charge_rate(peak_kw: float | None) -> str:
    if peak_kw is None:
        return "unknown"
    if peak_kw >= 22.0:
        return "fast_dc"
    if peak_kw >= 7.0:
        return "medium_ac"
    return "slow_ac"


def compute_charging_intelligence(telemetry_records: list[Any]) -> dict[str, Any]:
    """Detect genuine charging sessions from negative-current or rising-SOC telemetry."""
    if not telemetry_records:
        return {
            "has_charging_sessions": False,
            "current_charging_status": "unavailable",
            "sessions": [],
            "summary": {
                "total_sessions": 0,
                "fast_sessions": 0,
                "slow_or_ac_sessions": 0,
                "total_energy_delivered_kwh": None,
                "avg_charging_power_kw": None,
            },
            "reason": "No battery telemetry records available to evaluate charging activity.",
        }

    latest = telemetry_records[-1]
    latest_curr = _to_float(getattr(latest, "current_a", None))
    latest_power_kw = compute_instantaneous_power_kw(
        getattr(latest, "voltage_v", None), latest_curr
    )

    is_currently_charging = latest_curr is not None and latest_curr < -0.5

    # Group contiguous charging segments: current_a < -0.5 OR consecutive positive SOC gain
    sessions: list[dict[str, Any]] = []
    current_group: list[Any] = []

    for idx, rec in enumerate(telemetry_records):
        curr = _to_float(getattr(rec, "current_a", None))
        soc = _to_float(getattr(rec, "soc_percentage", None))
        prev_soc = (
            _to_float(getattr(telemetry_records[idx - 1], "soc_percentage", None))
            if idx > 0
            else None
        )
        is_charge_point = (curr is not None and curr < -0.5) or (
            soc is not None and prev_soc is not None and soc > prev_soc and (curr is None or curr <= 0.5)
        )

        if is_charge_point:
            current_group.append(rec)
        else:
            if len(current_group) >= 2:
                sessions.append(_summarize_charging_group(len(sessions) + 1, current_group))
            current_group = []

    if len(current_group) >= 2:
        sessions.append(_summarize_charging_group(len(sessions) + 1, current_group))

    fast_count = sum(1 for s in sessions if s["charge_type"] == "fast_dc")
    slow_count = sum(1 for s in sessions if s["charge_type"] in ("slow_ac", "medium_ac"))

    energies = [s["energy_delivered_kwh"] for s in sessions if s["energy_delivered_kwh"] is not None]
    avg_powers = [s["avg_power_kw"] for s in sessions if s["avg_power_kw"] is not None]

    return {
        "has_charging_sessions": len(sessions) > 0,
        "current_charging_status": "charging" if is_currently_charging else "not_charging",
        "current_charging_power_kw": (
            round(abs(latest_power_kw), 2)
            if is_currently_charging and latest_power_kw is not None
            else 0.0 if latest_curr is not None else None
        ),
        "sessions": sessions,
        "summary": {
            "total_sessions": len(sessions),
            "fast_sessions": fast_count,
            "slow_or_ac_sessions": slow_count,
            "total_energy_delivered_kwh": round(sum(energies), 3) if energies else None,
            "avg_charging_power_kw": (
                round(sum(avg_powers) / len(avg_powers), 2) if avg_powers else None
            ),
        },
        "reason": (
            None
            if sessions
            else "No contiguous charging sessions (negative charge current or rising SOC) found in recorded telemetry."
        ),
    }


def _summarize_charging_group(session_num: int, group: list[Any]) -> dict[str, Any]:
    start_ts = getattr(group[0], "recorded_at", None)
    end_ts = getattr(group[-1], "recorded_at", None)
    duration_min: float | None = None
    if isinstance(start_ts, datetime) and isinstance(end_ts, datetime):
        duration_min = round(max(0.0, (end_ts - start_ts).total_seconds() / 60.0), 2)

    socs = [_to_float(getattr(r, "soc_percentage", None)) for r in group]
    socs_clean = [s for s in socs if s is not None]
    start_soc = socs_clean[0] if socs_clean else None
    end_soc = socs_clean[-1] if socs_clean else None

    powers_kw = []
    for r in group:
        p = compute_instantaneous_power_kw(
            getattr(r, "voltage_v", None), getattr(r, "current_a", None)
        )
        if p is not None and p < 0:
            powers_kw.append(abs(p))

    avg_p = round(sum(powers_kw) / len(powers_kw), 2) if powers_kw else None
    peak_p = round(max(powers_kw), 2) if powers_kw else None

    energy_kwh: float | None = None
    if len(group) >= 2:
        total_kwh = 0.0
        integrated = False
        for i in range(1, len(group)):
            t0 = getattr(group[i - 1], "recorded_at", None)
            t1 = getattr(group[i], "recorded_at", None)
            p0 = compute_instantaneous_power_kw(
                getattr(group[i - 1], "voltage_v", None),
                getattr(group[i - 1], "current_a", None),
            )
            p1 = compute_instantaneous_power_kw(
                getattr(group[i], "voltage_v", None),
                getattr(group[i], "current_a", None),
            )
            if isinstance(t0, datetime) and isinstance(t1, datetime) and p0 is not None and p1 is not None:
                dt_hours = max(0.0, (t1 - t0).total_seconds() / 3600.0)
                total_kwh += ((abs(p0) + abs(p1)) / 2.0) * dt_hours
                integrated = True
        if integrated:
            energy_kwh = round(total_kwh, 3)

    return {
        "session_id": f"CHG-{session_num:03d}",
        "start_time": start_ts,
        "end_time": end_ts,
        "duration_minutes": duration_min,
        "start_soc_percentage": start_soc,
        "end_soc_percentage": end_soc,
        "soc_gained_percentage": (
            round(end_soc - start_soc, 2)
            if start_soc is not None and end_soc is not None
            else None
        ),
        "avg_power_kw": avg_p,
        "peak_power_kw": peak_p,
        "energy_delivered_kwh": energy_kwh,
        "charge_type": _classify_charge_rate(peak_p),
        "samples": len(group),
    }


def compute_battery_lifetime(
    health_records: list[Any],
    telemetry_records: list[Any],
) -> dict[str, Any]:
    """Combine historical SOH degradation, thermal exposure, and experimental ML forecast."""
    soh = compute_soh_analytics(health_records, telemetry_records)
    temps = [
        _to_float(getattr(r, "temperature_c", None))
        for r in telemetry_records
    ]
    clean_temps = [t for t in temps if t is not None]
    charging = compute_charging_intelligence(telemetry_records)

    latest_tel = telemetry_records[-1] if telemetry_records else None
    current_cycle = getattr(latest_tel, "cycle_count", None) if latest_tel else None
    current_soh = soh["latest_soh_percentage"]

    try:
        ml_forecast = forecast_vehicle_degradation(
            current_cycle=current_cycle,
            current_soh=current_soh,
        )
    except FileNotFoundError:
        ml_forecast = {
            "available": False,
            "reason": "ML model artifacts not available.",
        }

    return {
        "soh_summary": soh,
        "thermal_exposure": {
            "sample_count": len(clean_temps),
            "avg_temperature_c": round(sum(clean_temps) / len(clean_temps), 2) if clean_temps else None,
            "max_temperature_c": round(max(clean_temps), 2) if clean_temps else None,
            "elevated_temp_samples_gt_35c": sum(1 for t in clean_temps if t > 35.0),
            "high_temp_samples_gt_45c": sum(1 for t in clean_temps if t > 45.0),
        },
        "charging_behavior": charging["summary"],
        "experimental_ml_forecast": ml_forecast,
    }


def compute_regenerative_braking(telemetry_records: list[Any]) -> dict[str, Any]:
    """Report regenerative braking availability honestly based on sensor schema."""
    negative_current_points = [
        r for r in telemetry_records
        if (_to_float(getattr(r, "current_a", None)) or 0.0) < -0.5
    ]

    return {
        "available": False,
        "recovered_energy_kwh": None,
        "regenerative_power_kw": None,
        "recovery_efficiency_percentage": None,
        "reason": (
            "Vehicle speed, wheel/brake-pedal state, and drivetrain regeneration flags are "
            "not present in battery_telemetry. Pack current alone cannot distinguish driving "
            "regenerative braking from stationary charging."
        ),
        "observed_negative_current_samples": len(negative_current_points),
    }


def compute_thermal_management(telemetry_records: list[Any]) -> dict[str, Any]:
    """Monitor pack temperature trends, variation, exposure, and rule-based warnings."""
    tel_analytics = compute_telemetry_analytics(telemetry_records)
    temp_summary = tel_analytics["temperature_c"]

    clean_temps = [
        _to_float(getattr(r, "temperature_c", None))
        for r in telemetry_records
        if _to_float(getattr(r, "temperature_c", None)) is not None
    ]

    variation_c = (
        round(temp_summary["max"] - temp_summary["min"], 2)
        if temp_summary["max"] is not None and temp_summary["min"] is not None
        else None
    )

    warnings: list[str] = []
    for rec in telemetry_records:
        analysis = analyze_battery_condition(
            voltage_v=getattr(rec, "voltage_v", None),
            current_a=getattr(rec, "current_a", None),
            temperature_c=getattr(rec, "temperature_c", None),
            soc_percentage=getattr(rec, "soc_percentage", None),
        )
        for w in analysis["warnings"]:
            if "temperature" in w.lower() and w not in warnings:
                warnings.append(w)

    if temp_summary["max"] is not None and 38.0 < temp_summary["max"] <= 45.0:
        warnings.append(
            f"Elevated pack temperature observed (peak {temp_summary['max']} °C, approaching 45 °C rule limit)"
        )

    series = [
        {
            "id": getattr(rec, "id", None),
            "recorded_at": getattr(rec, "recorded_at", None),
            "temperature_c": _to_float(getattr(rec, "temperature_c", None)),
        }
        for rec in telemetry_records
    ]

    return {
        "has_data": temp_summary["count"] > 0,
        "summary": {
            **temp_summary,
            "variation_c": variation_c,
        },
        "exposure_bands": {
            "cold_lt_0c": sum(1 for t in clean_temps if t < 0.0),
            "optimal_0_to_35c": sum(1 for t in clean_temps if 0.0 <= t <= 35.0),
            "elevated_35_to_45c": sum(1 for t in clean_temps if 35.0 < t <= 45.0),
            "high_gt_45c": sum(1 for t in clean_temps if t > 45.0),
        },
        "thermal_warnings": warnings,
        "cell_temperatures": {
            "available": False,
            "reason": "Only pack-level temperature_c is recorded; per-cell thermistor telemetry is unavailable.",
        },
        "cooling_system_status": {
            "available": False,
            "control_capable": False,
            "reason": (
                "Cooling pump/fan/valve telemetry is unavailable. CellCare is a read-only "
                "monitoring platform and does not control the vehicle cooling system."
            ),
        },
        "series": series,
    }


def _detect_zscore_outliers(
    records: list[Any], attr: str, label: str, unit: str, z_threshold: float = 2.5
) -> list[dict[str, Any]]:
    pairs = [
        (r, _to_float(getattr(r, attr, None)))
        for r in records
        if _to_float(getattr(r, attr, None)) is not None
    ]
    if len(pairs) < 5:
        return []

    vals = [v for _, v in pairs]
    mean = sum(vals) / len(vals)
    std = pstdev(vals)
    if std < 1e-6:
        return []

    findings = []
    for rec, val in pairs:
        z = abs(val - mean) / std
        if z >= z_threshold:
            findings.append(
                {
                    "category": label,
                    "severity": "advisory",
                    "classification": "Statistical telemetry outlier (not a confirmed fault)",
                    "message": f"Unusual {label.lower()} reading: {round(val, 2)} {unit} (z-score {round(z, 2)} vs mean {round(mean, 2)} {unit})",
                    "recorded_at": getattr(rec, "recorded_at", None),
                    "value": round(val, 2),
                    "unit": unit,
                }
            )
    return findings


def compute_predictive_maintenance(
    telemetry_records: list[Any],
    health_records: list[Any],
) -> dict[str, Any]:
    """Detect rule-based and statistical telemetry anomalies without fabricating DTCs."""
    anomalies: list[dict[str, Any]] = []
    seen_rule_msgs: set[str] = set()

    for rec in telemetry_records:
        analysis = analyze_battery_condition(
            voltage_v=getattr(rec, "voltage_v", None),
            current_a=getattr(rec, "current_a", None),
            temperature_c=getattr(rec, "temperature_c", None),
            soc_percentage=getattr(rec, "soc_percentage", None),
        )
        for w in analysis["warnings"]:
            key = f"{w}:{getattr(rec, 'id', '')}"
            if key not in seen_rule_msgs:
                seen_rule_msgs.add(key)
                anomalies.append(
                    {
                        "category": "Threshold Rule",
                        "severity": "warning",
                        "classification": "Prototype monitoring rule warning (not an OEM DTC)",
                        "message": w,
                        "recorded_at": getattr(rec, "recorded_at", None),
                        "value": None,
                        "unit": "",
                    }
                )

    anomalies.extend(_detect_zscore_outliers(telemetry_records, "voltage_v", "Voltage", "V"))
    anomalies.extend(_detect_zscore_outliers(telemetry_records, "current_a", "Current", "A"))
    anomalies.extend(_detect_zscore_outliers(telemetry_records, "temperature_c", "Temperature", "°C"))

    latest_health = health_records[-1] if health_records else None
    latest_soh = _to_float(getattr(latest_health, "soh_percentage", None)) if latest_health else None

    if latest_soh is None:
        degradation_risk = "unknown"
    elif latest_soh < 80.0:
        degradation_risk = "elevated"
    elif latest_soh < 90.0:
        degradation_risk = "moderate"
    else:
        degradation_risk = "low"

    recommendations: list[dict[str, str]] = []
    if degradation_risk == "elevated":
        recommendations.append(
            {
                "title": "High-Voltage Pack Capacity Evaluation",
                "basis": f"Recorded SOH is {latest_soh}% (below 80% reference benchmark).",
                "type": "Software Advisory",
            }
        )
    elif degradation_risk == "moderate":
        recommendations.append(
            {
                "title": "Routine Capacity & Thermal Trend Monitoring",
                "basis": f"Recorded SOH is {latest_soh}% (80–90% moderate aging band).",
                "type": "Software Advisory",
            }
        )

    if any(a["severity"] == "warning" for a in anomalies):
        recommendations.append(
            {
                "title": "Inspect Flagged Operating Thresholds",
                "basis": "One or more telemetry readings triggered prototype safety-rule thresholds.",
                "type": "Rule-Based Warning",
            }
        )

    return {
        "has_data": len(telemetry_records) > 0 or latest_health is not None,
        "records_evaluated": len(telemetry_records),
        "anomaly_count": len(anomalies),
        "anomalies": anomalies,
        "degradation_risk": degradation_risk,
        "latest_soh_percentage": latest_soh,
        "recommendations": recommendations,
        "dtc_status": {
            "available": False,
            "confirmed_faults": [],
            "disclaimer": (
                "No OEM CAN-bus Diagnostic Trouble Codes (DTCs) are read by this prototype. "
                "All findings above are software-generated telemetry rules or statistical checks, "
                "not confirmed hardware faults."
            ),
        },
    }


def compute_all_intelligence(
    vehicle: Any,
    telemetry_records: list[Any],
    health_records: list[Any],
) -> dict[str, Any]:
    latest_health = health_records[-1] if health_records else None
    return {
        "vehicle": {
            "id": getattr(vehicle, "id", None),
            "manufacturer": getattr(vehicle, "manufacturer", None),
            "model": getattr(vehicle, "model", None),
            "battery_capacity_kwh": getattr(vehicle, "battery_capacity_kwh", None),
        },
        "data_source": "simulated_prototype_telemetry",
        "range_efficiency": compute_range_and_efficiency(
            vehicle, telemetry_records, latest_health
        ),
        "charging_intelligence": compute_charging_intelligence(telemetry_records),
        "battery_lifetime": compute_battery_lifetime(health_records, telemetry_records),
        "regenerative_braking": compute_regenerative_braking(telemetry_records),
        "thermal_management": compute_thermal_management(telemetry_records),
        "predictive_maintenance": compute_predictive_maintenance(
            telemetry_records, health_records
        ),
    }
