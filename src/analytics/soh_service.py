from sqlalchemy.orm import Session

from src.database.models.battery_health import BatteryHealth
from src.analytics.soh_calculator import calculate_soh


def save_battery_health(
    db: Session,
    vehicle_id: int,
    measured_capacity_ah: float,
    reference_capacity_ah: float
):
    soh = calculate_soh(
        measured_capacity_ah,
        reference_capacity_ah
    )

    health_record = BatteryHealth(
        vehicle_id=vehicle_id,
        soh_percentage=soh,
        measured_capacity_ah=measured_capacity_ah,
        reference_capacity_ah=reference_capacity_ah
    )

    db.add(health_record)
    db.commit()
    db.refresh(health_record)

    return health_record
