
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from src.api.auth import authorize_vehicle_access, get_optional_current_user
from src.database.connection import get_db
from src.database.models.user import User
from src.database.models.vehicle import Vehicle
from src.database.models.battery_telemetry import BatteryTelemetry
from src.database.models.battery_health import BatteryHealth
from src.analytics.battery_analyzer import analyze_battery_condition
from src.analytics.telemetry_analytics import (
    compute_soc_analytics,
    compute_soh_analytics,
    compute_telemetry_analytics,
)

router = APIRouter(
    prefix="/api/v1/battery-health",
    tags=["Battery Health"]
)


def _normalize_dt(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


@router.get("/{vehicle_id}")
def get_battery_health_summary(
    vehicle_id: int,
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    vehicle = authorize_vehicle_access(vehicle_id, db, current_user)

    telemetry = (
        db.query(BatteryTelemetry)
        .filter(BatteryTelemetry.vehicle_id == vehicle_id)
        .order_by(BatteryTelemetry.recorded_at.desc())
        .first()
    )

    health = (
        db.query(BatteryHealth)
        .filter(BatteryHealth.vehicle_id == vehicle_id)
        .order_by(BatteryHealth.calculated_at.desc())
        .first()
    )

    if not telemetry:
        raise HTTPException(
            status_code=404,
            detail="No battery telemetry available"
        )

    analysis = analyze_battery_condition(
        voltage_v=telemetry.voltage_v,
        current_a=telemetry.current_a,
        temperature_c=telemetry.temperature_c,
        soc_percentage=telemetry.soc_percentage
    )

    return {
        "vehicle_id": vehicle.id,
        "manufacturer": vehicle.manufacturer,
        "model": vehicle.model,
        "battery_capacity_kwh": vehicle.battery_capacity_kwh,
        "soh_percentage": health.soh_percentage if health else None,
        "measured_capacity_ah": health.measured_capacity_ah if health else None,
        "reference_capacity_ah": health.reference_capacity_ah if health else None,
        "health_calculated_at": health.calculated_at if health else None,
        "soc_percentage": telemetry.soc_percentage,
        "voltage_v": telemetry.voltage_v,
        "current_a": telemetry.current_a,
        "temperature_c": telemetry.temperature_c,
        "cycle_count": telemetry.cycle_count,
        "discharge_capacity_ah": telemetry.discharge_capacity_ah,
        "battery_status": analysis["status"],
        "warnings": analysis["warnings"],
        "last_updated": telemetry.recorded_at
    }


@router.get("/{vehicle_id}/analytics")
def get_battery_analytics(
    vehicle_id: int,
    limit: int = Query(default=200, ge=1, le=500),
    start_date: datetime | None = Query(default=None),
    end_date: datetime | None = Query(default=None),
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    vehicle = authorize_vehicle_access(vehicle_id, db, current_user)

    start_dt = _normalize_dt(start_date)
    end_dt = _normalize_dt(end_date)
    if start_dt and end_dt and start_dt > end_dt:
        raise HTTPException(
            status_code=422,
            detail="start_date must be earlier than or equal to end_date"
        )

    telemetry_query = db.query(BatteryTelemetry).filter(
        BatteryTelemetry.vehicle_id == vehicle_id
    )
    if start_dt:
        telemetry_query = telemetry_query.filter(BatteryTelemetry.recorded_at >= start_dt)
    if end_dt:
        telemetry_query = telemetry_query.filter(BatteryTelemetry.recorded_at <= end_dt)

    telemetry_records = (
        telemetry_query
        .order_by(BatteryTelemetry.recorded_at.desc())
        .limit(limit)
        .all()
    )
    telemetry_records.reverse()

    health_query = db.query(BatteryHealth).filter(
        BatteryHealth.vehicle_id == vehicle_id
    )
    if start_dt:
        health_query = health_query.filter(BatteryHealth.calculated_at >= start_dt)
    if end_dt:
        health_query = health_query.filter(BatteryHealth.calculated_at <= end_dt)

    health_records = (
        health_query
        .order_by(BatteryHealth.calculated_at.asc())
        .all()
    )

    return {
        "vehicle_id": vehicle.id,
        "manufacturer": vehicle.manufacturer,
        "model": vehicle.model,
        "battery_capacity_kwh": vehicle.battery_capacity_kwh,
        "data_source": "simulated_prototype_telemetry",
        "filters": {
            "limit": limit,
            "start_date": start_dt,
            "end_date": end_dt,
        },
        "soc_analytics": compute_soc_analytics(telemetry_records),
        "soh_analytics": compute_soh_analytics(health_records, telemetry_records),
        "telemetry_analytics": compute_telemetry_analytics(telemetry_records),
        "range_estimation": {
            "available": False,
            "estimated_range_km": None,
            "reason": "Energy consumption rate (kWh/100 km) telemetry is unavailable.",
        },
    }
