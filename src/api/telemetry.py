
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field

from src.api.auth import authorize_vehicle_access, get_optional_current_user
from src.database.connection import get_db
from src.database.models.battery_telemetry import BatteryTelemetry
from src.database.models.user import User
from src.database.models.vehicle import Vehicle
from src.analytics.battery_analyzer import analyze_battery_condition

router = APIRouter(
    prefix="/api/v1/telemetry",
    tags=["Battery Telemetry"]
)


class TelemetryInput(BaseModel):
    vehicle_id: int
    voltage_v: float | None = None
    current_a: float | None = None
    temperature_c: float | None = None
    soc_percentage: float | None = Field(default=None, ge=0, le=100)
    discharge_capacity_ah: float | None = None
    cycle_count: int | None = Field(default=None, ge=0)


@router.post("/")
def save_telemetry(
    data: TelemetryInput,
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    authorize_vehicle_access(data.vehicle_id, db, current_user)

    record = BatteryTelemetry(**data.model_dump())

    try:
        db.add(record)
        db.commit()
        db.refresh(record)

        return {
            "message": "Battery telemetry saved successfully",
            "telemetry_id": record.id,
            "vehicle_id": record.vehicle_id
        }

    except Exception:
        db.rollback()

        raise HTTPException(
            status_code=500,
            detail="Unable to save battery telemetry"
        )


@router.get("/{vehicle_id}")
def get_vehicle_telemetry(
    vehicle_id: int,
    limit: int = Query(default=100, ge=1, le=500),
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    authorize_vehicle_access(vehicle_id, db, current_user)

    records = (
        db.query(BatteryTelemetry)
        .filter(BatteryTelemetry.vehicle_id == vehicle_id)
        .order_by(BatteryTelemetry.recorded_at.desc())
        .limit(limit)
        .all()
    )

    # Reverse the latest records into chronological order.
    records.reverse()

    return [
        {
            "id": record.id,
            "vehicle_id": record.vehicle_id,
            "voltage_v": record.voltage_v,
            "current_a": record.current_a,
            "temperature_c": record.temperature_c,
            "soc_percentage": record.soc_percentage,
            "discharge_capacity_ah": record.discharge_capacity_ah,
            "cycle_count": record.cycle_count,
            "recorded_at": record.recorded_at,
            "battery_analysis": analyze_battery_condition(
                voltage_v=record.voltage_v,
                current_a=record.current_a,
                temperature_c=record.temperature_c,
                soc_percentage=record.soc_percentage
            )
        }
        for record in records
    ]
