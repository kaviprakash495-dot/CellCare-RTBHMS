from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from src.analytics.advanced_intelligence import compute_all_intelligence
from src.api.auth import authorize_vehicle_access, get_optional_current_user
from src.database.connection import get_db
from src.database.models.battery_health import BatteryHealth
from src.database.models.battery_telemetry import BatteryTelemetry
from src.database.models.user import User
from src.database.models.vehicle import Vehicle

router = APIRouter(
    prefix="/api/v1/intelligence",
    tags=["Advanced Battery Intelligence"],
)


@router.get("/{vehicle_id}")
def get_advanced_battery_intelligence(
    vehicle_id: int,
    limit: int = Query(default=200, ge=1, le=500),
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    vehicle = authorize_vehicle_access(vehicle_id, db, current_user)

    telemetry_records = (
        db.query(BatteryTelemetry)
        .filter(BatteryTelemetry.vehicle_id == vehicle_id)
        .order_by(BatteryTelemetry.recorded_at.desc())
        .limit(limit)
        .all()
    )
    telemetry_records.reverse()

    health_records = (
        db.query(BatteryHealth)
        .filter(BatteryHealth.vehicle_id == vehicle_id)
        .order_by(BatteryHealth.calculated_at.asc())
        .all()
    )

    return compute_all_intelligence(vehicle, telemetry_records, health_records)
