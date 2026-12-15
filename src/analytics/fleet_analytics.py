"""Dealership fleet-level battery health, telemetry, thermal, and alert analytics."""

from typing import Any

from src.analytics.advanced_intelligence import (
    compute_all_intelligence,
    compute_charging_intelligence,
    compute_predictive_maintenance,
)
from src.analytics.battery_analyzer import analyze_battery_condition
from src.analytics.telemetry_analytics import (
    compute_metric_summary,
    compute_soc_analytics,
    compute_soh_analytics,
    compute_telemetry_analytics,
)
from src.ml.predictor import forecast_vehicle_degradation


def build_vehicle_fleet_row(
    vehicle: Any,
    telemetry_records: list[Any],
    health_records: list[Any],
) -> dict[str, Any]:
    """Build sanitized fleet row for a single vehicle (never exposes owner PII)."""
    latest_tel = telemetry_records[-1] if telemetry_records else None
    latest_health = health_records[-1] if health_records else None

    if latest_tel is not None:
        analysis = analyze_battery_condition(
            voltage_v=getattr(latest_tel, "voltage_v", None),
            current_a=getattr(latest_tel, "current_a", None),
            temperature_c=getattr(latest_tel, "temperature_c", None),
            soc_percentage=getattr(latest_tel, "soc_percentage", None),
        )
        battery_status = analysis["status"]
        warnings = analysis["warnings"]
        telemetry_available = True
        connection_status = "connected"
    else:
        battery_status = "UNAVAILABLE"
        warnings = []
        telemetry_available = False
        connection_status = "unavailable"

    soh_pct = (
        float(latest_health.soh_percentage)
        if latest_health and latest_health.soh_percentage is not None
        else None
    )
    requires_attention = battery_status == "WARNING" or (
        soh_pct is not None and soh_pct < 80.0
    )
    charging = compute_charging_intelligence(telemetry_records)

    return {
        "id": vehicle.id,
        "manufacturer": vehicle.manufacturer,
        "model": vehicle.model,
        "registration_number": vehicle.registration_number,
        "battery_capacity_kwh": vehicle.battery_capacity_kwh,
        "telemetry_available": telemetry_available,
        "connection_status": connection_status,
        "data_source": (
            "simulated_prototype_telemetry" if telemetry_available else "unavailable"
        ),
        "soc_percentage": latest_tel.soc_percentage if latest_tel else None,
        "soh_percentage": soh_pct,
        "measured_capacity_ah": (
            latest_health.measured_capacity_ah if latest_health else None
        ),
        "reference_capacity_ah": (
            latest_health.reference_capacity_ah if latest_health else None
        ),
        "voltage_v": latest_tel.voltage_v if latest_tel else None,
        "current_a": latest_tel.current_a if latest_tel else None,
        "temperature_c": latest_tel.temperature_c if latest_tel else None,
        "cycle_count": latest_tel.cycle_count if latest_tel else None,
        "battery_status": battery_status,
        "requires_attention": requires_attention,
        "warnings": warnings,
        "warnings_count": len(warnings),
        "charging_sessions_count": charging["summary"]["total_sessions"],
        "last_updated": latest_tel.recorded_at if latest_tel else None,
    }


def compute_fleet_overview(
    dealership: Any,
    vehicle_bundles: list[tuple[Any, list[Any], list[Any]]],
) -> dict[str, Any]:
    """Compute dealership-wide fleet metrics, comparisons, trends, and alerts."""
    rows = []
    all_alerts = []
    trend_points = []

    total_charging_sessions = 0
    total_energy_delivered_kwh = 0.0
    has_any_energy = False

    for vehicle, tel_records, health_records in vehicle_bundles:
        row = build_vehicle_fleet_row(vehicle, tel_records, health_records)
        rows.append(row)

        for warning in row["warnings"]:
            all_alerts.append(
                {
                    "vehicle_id": vehicle.id,
                    "vehicle_label": f"{vehicle.manufacturer} {vehicle.model}",
                    "severity": "warning",
                    "classification": "Prototype rule warning (not OEM DTC)",
                    "message": warning,
                    "recorded_at": row["last_updated"],
                }
            )

        if row["soh_percentage"] is not None and row["soh_percentage"] < 80.0:
            all_alerts.append(
                {
                    "vehicle_id": vehicle.id,
                    "vehicle_label": f"{vehicle.manufacturer} {vehicle.model}",
                    "severity": "critical",
                    "classification": "Capacity degradation threshold (< 80% SOH)",
                    "message": (
                        f"SOH at {row['soh_percentage']}% (below 80% benchmark)"
                    ),
                    "recorded_at": row["last_updated"],
                }
            )

        charging = compute_charging_intelligence(tel_records)
        total_charging_sessions += charging["summary"]["total_sessions"]

        if charging["summary"]["total_energy_delivered_kwh"] is not None:
            total_energy_delivered_kwh += charging["summary"][
                "total_energy_delivered_kwh"
            ]
            has_any_energy = True

        for record in tel_records[-20:]:
            trend_points.append(
                {
                    "vehicle_id": vehicle.id,
                    "vehicle_label": f"{vehicle.manufacturer} {vehicle.model}",
                    "recorded_at": record.recorded_at,
                    "soc_percentage": record.soc_percentage,
                    "temperature_c": record.temperature_c,
                    "voltage_v": record.voltage_v,
                }
            )

    trend_points.sort(
        key=lambda point: (
            point["recorded_at"].isoformat() if point["recorded_at"] else ""
        )
    )

    total_vehicles = len(rows)
    connected_vehicles = sum(1 for row in rows if row["telemetry_available"])
    unavailable_vehicles = total_vehicles - connected_vehicles
    normal_vehicles = sum(
        1
        for row in rows
        if row["telemetry_available"] and not row["requires_attention"]
    )
    attention_vehicles = sum(1 for row in rows if row["requires_attention"])

    soc_summary = compute_metric_summary(
        [row["soc_percentage"] for row in rows], digits=1
    )
    soh_summary = compute_metric_summary(
        [row["soh_percentage"] for row in rows], digits=1
    )
    temp_summary = compute_metric_summary(
        [row["temperature_c"] for row in rows], digits=1
    )

    soh_distribution = [
        {
            "bucket": "Healthy (>= 90%)",
            "count": sum(
                1
                for row in rows
                if row["soh_percentage"] is not None
                and row["soh_percentage"] >= 90.0
            ),
        },
        {
            "bucket": "Moderate (80–89.9%)",
            "count": sum(
                1
                for row in rows
                if row["soh_percentage"] is not None
                and 80.0 <= row["soh_percentage"] < 90.0
            ),
        },
        {
            "bucket": "Degraded (< 80%)",
            "count": sum(
                1
                for row in rows
                if row["soh_percentage"] is not None
                and row["soh_percentage"] < 80.0
            ),
        },
        {
            "bucket": "Unavailable",
            "count": sum(1 for row in rows if row["soh_percentage"] is None),
        },
    ]

    simulated_reminders = [
        {
            "id": "dlr-sim-1",
            "title": "Routine Fleet High-Voltage Pack Audit",
            "detail": "Quarterly dealership visual & connector check",
            "badge": "Simulated",
        },
        {
            "id": "dlr-sim-2",
            "title": "Thermal Calibration Review",
            "detail": "Review vehicles exceeding 38 °C peak pack temperature",
            "badge": "Simulated",
        },
    ]

    dealership_data = {
        "id": dealership.id if dealership else None,
        "name": dealership.name if dealership else "Unassigned Dealership",
        "code": dealership.code if dealership else None,
        "location": dealership.location if dealership else None,
    }
    data_notice = (
        "Fleet metrics aggregate recorded prototype telemetry only. "
        "Vehicles without telemetry records are reported as Unavailable."
    )

    return {
        "dealership": dealership_data,
        "data_notice": data_notice,
        "summary": {
            "total_vehicles": total_vehicles,
            "connected_vehicles": connected_vehicles,
            "unavailable_telemetry_vehicles": unavailable_vehicles,
            "normal_vehicles": normal_vehicles,
            "attention_required_vehicles": attention_vehicles,
            "critical_alerts_count": sum(
                1 for alert in all_alerts if alert["severity"] == "critical"
            ),
        },
        "fleet_soc_summary": soc_summary,
        "fleet_soh_summary": soh_summary,
        "fleet_temperature_summary": temp_summary,
        "fleet_charging_summary": {
            "total_sessions": total_charging_sessions,
            "total_energy_delivered_kwh": (
                round(total_energy_delivered_kwh, 3) if has_any_energy else None
            ),
        },
        "soh_distribution": soh_distribution,
        "fleet_trends": trend_points[-60:],
        "vehicles": rows,
        "alerts": all_alerts,
        "simulated_reminders": simulated_reminders,
    }


def build_dealership_vehicle_diagnostics(
    vehicle: Any,
    tel_records: list[Any],
    health_records: list[Any],
) -> dict[str, Any]:
    """Build complete sanitized diagnostics for one dealership-assigned vehicle."""
    row = build_vehicle_fleet_row(vehicle, tel_records, health_records)
    soc_analytics = compute_soc_analytics(tel_records)
    soh_analytics = compute_soh_analytics(health_records, tel_records)
    telemetry_analytics = compute_telemetry_analytics(tel_records)
    intelligence = compute_all_intelligence(vehicle, tel_records, health_records)

    latest_tel = tel_records[-1] if tel_records else None
    latest_health = health_records[-1] if health_records else None

    try:
        experimental_prediction = forecast_vehicle_degradation(
            current_cycle=latest_tel.cycle_count if latest_tel else None,
            current_soh=latest_health.soh_percentage if latest_health else None,
        )
    except FileNotFoundError:
        experimental_prediction = {
            "available": False,
            "reason": "ML model artifacts not available.",
        }

    pm = compute_predictive_maintenance(tel_records, health_records)

    return {
        "vehicle": row,
        "soc_analytics": soc_analytics,
        "soh_analytics": soh_analytics,
        "telemetry_analytics": telemetry_analytics,
        "intelligence": intelligence,
        "experimental_ai_prediction": experimental_prediction,
        "predictive_maintenance": pm,
    }
