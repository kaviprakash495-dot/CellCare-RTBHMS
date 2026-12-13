from sqlalchemy import text

from src.database.connection import engine, Base
from src.database.models import (
    Dealership,
    Vehicle,
    BatteryTelemetry,
    BatteryHealth,
    User,
    UserSession,
)


def initialize_database():
    Base.metadata.create_all(bind=engine)

    # Safe, idempotent schema updates and performance indexes without data loss.
    statements = [
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS dealership_id INTEGER REFERENCES dealerships(id)",
        "ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS owner_user_id INTEGER REFERENCES users(id)",
        "ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS dealership_id INTEGER REFERENCES dealerships(id)",
        "CREATE INDEX IF NOT EXISTS ix_battery_telemetry_vehicle_time ON battery_telemetry (vehicle_id, recorded_at DESC)",
        "CREATE INDEX IF NOT EXISTS ix_battery_health_vehicle_time ON battery_health (vehicle_id, calculated_at DESC)",
        "CREATE INDEX IF NOT EXISTS ix_vehicles_owner_user_id ON vehicles (owner_user_id)",
        "CREATE INDEX IF NOT EXISTS ix_vehicles_dealership_id ON vehicles (dealership_id)",
        "CREATE INDEX IF NOT EXISTS ix_user_sessions_expires_at ON user_sessions (expires_at)",
    ]

    with engine.begin() as conn:
        for stmt in statements:
            conn.execute(text(stmt))

    print("RTBHMS database tables, migrations, and indexes applied successfully!")


if __name__ == "__main__":
    initialize_database()
