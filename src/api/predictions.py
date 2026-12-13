import json
import os

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from src.api.auth import authorize_vehicle_access, get_optional_current_user
from src.database.connection import get_db
from src.database.models.battery_health import BatteryHealth
from src.database.models.battery_telemetry import BatteryTelemetry
from src.database.models.user import User
from src.database.models.vehicle import Vehicle
from src.ml.predictor import (
    PROJECT_ROOT,
    forecast_vehicle_degradation,
    load_model_artifacts,
    predict_lab_cycle_soh,
)

router = APIRouter(
    prefix="/api/v1/predictions",
    tags=["AI Battery Health Predictions"],
)

INSPECTION_REPORT_PATH = os.path.join(
    PROJECT_ROOT, "reports", "dataset_inspection_report.json"
)


class LabCycleFeaturesInput(BaseModel):
    discharge_mean_voltage_v: float = Field(..., ge=2.0, le=4.5)
    discharge_min_voltage_v: float = Field(..., ge=1.5, le=4.3)
    discharge_max_voltage_v: float = Field(..., ge=2.5, le=4.5)
    discharge_std_voltage_v: float = Field(..., ge=0.0, le=1.0)
    discharge_voltage_drop_v: float = Field(..., ge=-0.5, le=2.5)
    discharge_dv_dt_mean: float = Field(default=-0.0003, ge=-0.1, le=0.1)
    charge_mean_voltage_v: float | None = Field(default=None, ge=2.5, le=4.5)
    charge_cv_fraction: float | None = Field(default=None, ge=0.0, le=1.0)
    internal_resistance_ohm: float | None = Field(default=None, ge=0.0, le=2.0)


@router.get("/model-info")
def get_model_info():
    try:
        artifacts = load_model_artifacts()
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    inspection = None
    if os.path.exists(INSPECTION_REPORT_PATH):
        with open(INSPECTION_REPORT_PATH, "r", encoding="utf-8") as f:
            inspection = json.load(f)

    return {
        "status": "ready",
        "metadata": artifacts["metadata"],
        "dataset_inspection": inspection,
    }


@router.post("/soh-lab")
def predict_lab_soh(payload: LabCycleFeaturesInput):
    try:
        return predict_lab_cycle_soh(payload.model_dump())
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.get("/{vehicle_id}")
def get_vehicle_predictions(
    vehicle_id: int,
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    vehicle = authorize_vehicle_access(vehicle_id, db, current_user)

    latest_telemetry = (
        db.query(BatteryTelemetry)
        .filter(BatteryTelemetry.vehicle_id == vehicle_id)
        .order_by(BatteryTelemetry.recorded_at.desc())
        .first()
    )
    health_records = (
        db.query(BatteryHealth)
        .filter(BatteryHealth.vehicle_id == vehicle_id)
        .order_by(BatteryHealth.calculated_at.asc())
        .all()
    )
    latest_health = health_records[-1] if health_records else None

    current_cycle = latest_telemetry.cycle_count if latest_telemetry else None
    current_soh = latest_health.soh_percentage if latest_health else None

    try:
        forecast = forecast_vehicle_degradation(
            current_cycle=current_cycle,
            current_soh=current_soh,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return {
        "vehicle": {
            "id": vehicle.id,
            "manufacturer": vehicle.manufacturer,
            "model": vehicle.model,
            "battery_capacity_kwh": vehicle.battery_capacity_kwh,
        },
        "measured_state": {
            "soh_percentage": current_soh,
            "measured_capacity_ah": (
                latest_health.measured_capacity_ah if latest_health else None
            ),
            "reference_capacity_ah": (
                latest_health.reference_capacity_ah if latest_health else None
            ),
            "cycle_count": current_cycle,
            "last_calculated_at": (
                latest_health.calculated_at if latest_health else None
            ),
            "telemetry_source": "simulated_prototype_telemetry",
        },
        "forecast": forecast,
    }
