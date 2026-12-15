from src.database.connection import SessionLocal
from src.database.models.vehicle import Vehicle
from src.analytics.soh_service import save_battery_health

db = SessionLocal()

try:
    vehicle = Vehicle(
        manufacturer="DEMO",
        model="RTBHMS Test Vehicle",
        battery_capacity_kwh=30.0,
        registration_number="RTBHMS-TEST-001"
    )

    db.add(vehicle)
    db.commit()
    db.refresh(vehicle)

    health = save_battery_health(
        db=db,
        vehicle_id=vehicle.id,
        measured_capacity_ah=85,
        reference_capacity_ah=100
    )

    print("Demo vehicle ID:", vehicle.id)
    print("Calculated SOH:", health.soh_percentage, "%")
    print("Database record saved successfully!")

except Exception:
    db.rollback()
    raise

finally:
    db.close()
