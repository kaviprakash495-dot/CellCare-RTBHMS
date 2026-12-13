from math import isfinite
from typing import Any

from src.analytics.battery_analyzer import analyze_battery_condition
from src.analytics.soh_calculator import calculate_soh


def _to_finite_float(value: Any) -> float | None:
    if value is None:
        return None
    try:
        numeric = float(value)
    except (TypeError, ValueError):
        return None
    return numeric if isfinite(numeric) else None


def compute_metric_summary(values: list[Any], digits: int = 2) -> dict[str, Any]:
    """Compute min, max, average, latest, and net delta over non-null values."""
    clean = [v for v in (_to_finite_float(item) for item in values) if v is not None]
    if not clean:
        return {
            "count": 0,
            "latest": None,
            "min": None,
            "max": None,
            "avg": None,
            "delta": None,
        }

    latest = round(clean[-1], digits)
    minimum = round(min(clean), digits)
    maximum = round(max(clean), digits)
    average = round(sum(clean) / len(clean), digits)
    delta = round(clean[-1] - clean[0], digits) if len(clean) >= 2 else None

    return {
        "count": len(clean),
        "latest": latest,
        "min": minimum,
        "max": maximum,
        "avg": average,
        "delta": delta,
    }


def compute_instantaneous_power_kw(
    voltage_v: Any, current_a: Any, digits: int = 2
) -> float | None:
    """Compute electrical power in kW as (V * I) / 1000."""
    v = _to_finite_float(voltage_v)
    i = _to_finite_float(current_a)
    if v is None or i is None:
        return None
    return round((v * i) / 1000.0, digits)


def classify_current_direction(current_a: Any, deadband_a: float = 0.5) -> str:
    """Classify pack electrical state from current sign (positive = discharge/load, negative = charge)."""
    i = _to_finite_float(current_a)
    if i is None:
        return "unavailable"
    if i > deadband_a:
        return "discharging"
    if i < -deadband_a:
        return "charging"
    return "idle"


def compute_soc_analytics(telemetry_records: list[Any]) -> dict[str, Any]:
    """Build chronological SOC analytics, charging/discharging counts, and trend points."""
    soc_values = [getattr(rec, "soc_percentage", None) for rec in telemetry_records]
    summary = compute_metric_summary(soc_values, digits=2)

    charging_steps = 0
    discharging_steps = 0
    steady_steps = 0
    series = []

    prev_soc: float | None = None

    for rec in telemetry_records:
        soc = _to_finite_float(getattr(rec, "soc_percentage", None))
        voltage = _to_finite_float(getattr(rec, "voltage_v", None))
        current = _to_finite_float(getattr(rec, "current_a", None))
        temp = _to_finite_float(getattr(rec, "temperature_c", None))
        power_kw = compute_instantaneous_power_kw(voltage, current)

        soc_delta: float | None = None
        if soc is not None and prev_soc is not None:
            soc_delta = round(soc - prev_soc, 2)
            if soc_delta > 0:
                charging_steps += 1
            elif soc_delta < 0:
                discharging_steps += 1
            else:
                steady_steps += 1
        elif soc is not None:
            # Single or initial reading: fallback to current sign for state tally if needed.
            pass

        if soc is not None:
            prev_soc = soc

        if soc_delta is not None and soc_delta != 0:
            trend_direction = "charging" if soc_delta > 0 else "discharging"
        else:
            trend_direction = classify_current_direction(current)

        series.append(
            {
                "id": getattr(rec, "id", None),
                "recorded_at": getattr(rec, "recorded_at", None),
                "soc_percentage": round(soc, 2) if soc is not None else None,
                "soc_delta": soc_delta,
                "voltage_v": round(voltage, 2) if voltage is not None else None,
                "current_a": round(current, 2) if current is not None else None,
                "temperature_c": round(temp, 2) if temp is not None else None,
                "power_kw": power_kw,
                "cycle_count": getattr(rec, "cycle_count", None),
                "discharge_capacity_ah": _to_finite_float(
                    getattr(rec, "discharge_capacity_ah", None)
                ),
                "trend_direction": trend_direction,
            }
        )

    latest_rec = telemetry_records[-1] if telemetry_records else None
    latest_current = (
        _to_finite_float(getattr(latest_rec, "current_a", None))
        if latest_rec
        else None
    )
    current_state = classify_current_direction(latest_current)

    return {
        "has_data": summary["count"] > 0,
        "has_trend": summary["count"] >= 2,
        "summary": summary,
        "current_state": current_state,
        "sign_convention": "Positive current (A) indicates discharge/load; negative current indicates charge inflow.",
        "transitions": {
            "charging_steps": charging_steps,
            "discharging_steps": discharging_steps,
            "steady_steps": steady_steps,
        },
        "series": series,
    }


def compute_soh_analytics(
    health_records: list[Any], telemetry_records: list[Any]
) -> dict[str, Any]:
    """Compute SOH, capacity retention, degradation, and documented reference capacity."""
    history = []
    for rec in health_records:
        measured = _to_finite_float(getattr(rec, "measured_capacity_ah", None))
        reference = _to_finite_float(getattr(rec, "reference_capacity_ah", None))
        stored_soh = _to_finite_float(getattr(rec, "soh_percentage", None))

        recalculated_soh = (
            calculate_soh(measured, reference)
            if measured is not None and reference is not None and reference > 0 and measured >= 0
            else stored_soh
        )
        degradation_pct = (
            round(max(0.0, 100.0 - recalculated_soh), 2)
            if recalculated_soh is not None
            else None
        )
        capacity_loss_ah = (
            round(reference - measured, 2)
            if measured is not None and reference is not None
            else None
        )

        history.append(
            {
                "id": getattr(rec, "id", None),
                "calculated_at": getattr(rec, "calculated_at", None),
                "soh_percentage": recalculated_soh,
                "measured_capacity_ah": round(measured, 2) if measured is not None else None,
                "reference_capacity_ah": round(reference, 2) if reference is not None else None,
                "capacity_loss_ah": capacity_loss_ah,
                "degradation_percentage": degradation_pct,
            }
        )

    latest = history[-1] if history else None
    first = history[0] if history else None

    historical_change_pct: float | None = None
    if len(history) >= 2 and latest and first:
        if (
            latest["soh_percentage"] is not None
            and first["soh_percentage"] is not None
        ):
            historical_change_pct = round(
                latest["soh_percentage"] - first["soh_percentage"], 2
            )

    discharge_summary = compute_metric_summary(
        [getattr(rec, "discharge_capacity_ah", None) for rec in telemetry_records],
        digits=2,
    )
    cycle_summary = compute_metric_summary(
        [getattr(rec, "cycle_count", None) for rec in telemetry_records],
        digits=0,
    )

    return {
        "has_data": latest is not None,
        "has_trend": len(history) >= 2,
        "latest_soh_percentage": latest["soh_percentage"] if latest else None,
        "measured_capacity_ah": latest["measured_capacity_ah"] if latest else None,
        "reference_capacity_ah": latest["reference_capacity_ah"] if latest else None,
        "capacity_loss_ah": latest["capacity_loss_ah"] if latest else None,
        "degradation_percentage": latest["degradation_percentage"] if latest else None,
        "historical_change_percentage": historical_change_pct,
        "last_calculated_at": latest["calculated_at"] if latest else None,
        "reference_documentation": {
            "formula": "SOH (%) = (Measured Capacity Ah / Reference Capacity Ah) * 100",
            "source": "Vehicle reference capacity stored in battery_health.reference_capacity_ah",
            "note": (
                "Both measured and reference capacities use Ampere-hour (Ah) on the same measurement basis."
            ),
        },
        "discharge_capacity_ah": discharge_summary,
        "cycle_count": cycle_summary,
        "history": history,
    }


def compute_telemetry_analytics(telemetry_records: list[Any]) -> dict[str, Any]:
    """Compute voltage, current, temperature, power, cycle, and rule-warning analytics."""
    voltages = [getattr(rec, "voltage_v", None) for rec in telemetry_records]
    currents = [getattr(rec, "current_a", None) for rec in telemetry_records]
    temps = [getattr(rec, "temperature_c", None) for rec in telemetry_records]
    cycles = [getattr(rec, "cycle_count", None) for rec in telemetry_records]
    capacities = [getattr(rec, "discharge_capacity_ah", None) for rec in telemetry_records]
    powers = [
        compute_instantaneous_power_kw(
            getattr(rec, "voltage_v", None),
            getattr(rec, "current_a", None),
        )
        for rec in telemetry_records
    ]

    warning_records = 0
    for rec in telemetry_records:
        analysis = analyze_battery_condition(
            voltage_v=getattr(rec, "voltage_v", None),
            current_a=getattr(rec, "current_a", None),
            temperature_c=getattr(rec, "temperature_c", None),
            soc_percentage=getattr(rec, "soc_percentage", None),
        )
        if analysis["status"] == "WARNING":
            warning_records += 1

    timestamps = [
        getattr(rec, "recorded_at", None)
        for rec in telemetry_records
        if getattr(rec, "recorded_at", None) is not None
    ]

    return {
        "has_data": len(telemetry_records) > 0,
        "record_count": len(telemetry_records),
        "warning_record_count": warning_records,
        "start_time": timestamps[0] if timestamps else None,
        "end_time": timestamps[-1] if timestamps else None,
        "voltage_v": compute_metric_summary(voltages, digits=2),
        "current_a": compute_metric_summary(currents, digits=2),
        "temperature_c": compute_metric_summary(temps, digits=2),
        "power_kw": compute_metric_summary(powers, digits=2),
        "cycle_count": compute_metric_summary(cycles, digits=0),
        "discharge_capacity_ah": compute_metric_summary(capacities, digits=2),
    }
