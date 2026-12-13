from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from src.analytics.fleet_analytics import (
    build_dealership_vehicle_diagnostics,
    compute_fleet_overview,
)
from src.api.auth import require_dealership_user
from src.database.connection import get_db
from src.database.models.battery_health import BatteryHealth
from src.database.models.battery_telemetry import BatteryTelemetry
from src.database.models.dealership import Dealership
from src.database.models.user import User
from src.database.models.vehicle import Vehicle

router = APIRouter(
    prefix="/api/v1/dealership",
    tags=["Dealership Fleet Analytics"],
)


class DealershipVehicleCreate(BaseModel):
    manufacturer: str = Field(..., min_length=1, max_length=100)
    model: str = Field(..., min_length=1, max_length=100)
    battery_capacity_kwh: float = Field(..., gt=0, le=500)
    registration_number: str | None = Field(default=None, max_length=50)


def _load_dealership_bundles(db: Session, dealership_id: int | None):
    if dealership_id is None:
        return []
    vehicles = (
        db.query(Vehicle)
        .filter(Vehicle.dealership_id == dealership_id)
        .order_by(Vehicle.id.asc())
        .all()
    )
    bundles = []
    for v in vehicles:
        tel = (
            db.query(BatteryTelemetry)
            .filter(BatteryTelemetry.vehicle_id == v.id)
            .order_by(BatteryTelemetry.recorded_at.desc())
            .limit(200)
            .all()
        )
        tel.reverse()
        health = (
            db.query(BatteryHealth)
            .filter(BatteryHealth.vehicle_id == v.id)
            .order_by(BatteryHealth.calculated_at.asc())
            .all()
        )
        bundles.append((v, tel, health))
    return bundles


@router.get("/overview")
def get_dealership_overview(
    current_user: User = Depends(require_dealership_user),
    db: Session = Depends(get_db),
):
    dealership = (
        db.query(Dealership).filter(Dealership.id == current_user.dealership_id).first()
        if current_user.dealership_id is not None
        else None
    )
    bundles = _load_dealership_bundles(db, current_user.dealership_id)
    return compute_fleet_overview(dealership, bundles)


@router.get("/vehicles")
def list_dealership_vehicles(
    search: str = Query(default="", max_length=100),
    status_filter: str = Query(default="all"),
    current_user: User = Depends(require_dealership_user),
    db: Session = Depends(get_db),
):
    dealership = (
        db.query(Dealership).filter(Dealership.id == current_user.dealership_id).first()
        if current_user.dealership_id is not None
        else None
    )
    bundles = _load_dealership_bundles(db, current_user.dealership_id)
    overview = compute_fleet_overview(dealership, bundles)
    vehicles = overview["vehicles"]

    q = search.strip().lower()
    if q:
        vehicles = [
            v
            for v in vehicles
            if q in (v["manufacturer"] or "").lower()
            or q in (v["model"] or "").lower()
            or q in (v["registration_number"] or "").lower()
            or q in str(v["id"])
        ]

    if status_filter == "normal":
        vehicles = [
            v for v in vehicles if v["telemetry_available"] and not v["requires_attention"]
        ]
    elif status_filter == "attention":
        vehicles = [v for v in vehicles if v["requires_attention"]]
    elif status_filter == "unavailable":
        vehicles = [v for v in vehicles if not v["telemetry_available"]]

    return {"total": len(vehicles), "vehicles": vehicles}


@router.post("/vehicles", status_code=status.HTTP_201_CREATED)
def register_dealership_vehicle(
    payload: DealershipVehicleCreate,
    current_user: User = Depends(require_dealership_user),
    db: Session = Depends(get_db),
):
    if current_user.dealership_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Dealership account is not linked to a dealership record",
        )

    reg = payload.registration_number.strip() if payload.registration_number else None
    if reg:
        existing = (
            db.query(Vehicle).filter(Vehicle.registration_number == reg).first()
        )
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A vehicle with this registration number already exists",
            )

    vehicle = Vehicle(
        manufacturer=payload.manufacturer.strip(),
        model=payload.model.strip(),
        battery_capacity_kwh=payload.battery_capacity_kwh,
        registration_number=reg,
        dealership_id=current_user.dealership_id,
    )
    db.add(vehicle)
    db.commit()
    db.refresh(vehicle)
    return {
        "id": vehicle.id,
        "manufacturer": vehicle.manufacturer,
        "model": vehicle.model,
        "battery_capacity_kwh": vehicle.battery_capacity_kwh,
        "registration_number": vehicle.registration_number,
        "dealership_id": vehicle.dealership_id,
    }


@router.get("/vehicles/{vehicle_id}")
def get_dealership_vehicle_detail(
    vehicle_id: int,
    current_user: User = Depends(require_dealership_user),
    db: Session = Depends(get_db),
):
    vehicle = db.query(Vehicle).filter(Vehicle.id == vehicle_id).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found")

    if (
        current_user.dealership_id is None
        or vehicle.dealership_id != current_user.dealership_id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Vehicle is not assigned to your dealership",
        )

    tel = (
        db.query(BatteryTelemetry)
        .filter(BatteryTelemetry.vehicle_id == vehicle.id)
        .order_by(BatteryTelemetry.recorded_at.desc())
        .limit(200)
        .all()
    )
    tel.reverse()
    health = (
        db.query(BatteryHealth)
        .filter(BatteryHealth.vehicle_id == vehicle.id)
        .order_by(BatteryHealth.calculated_at.asc())
        .all()
    )

    return build_dealership_vehicle_diagnostics(vehicle, tel, health)
