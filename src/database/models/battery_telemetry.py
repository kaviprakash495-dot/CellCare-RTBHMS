from sqlalchemy import Column, Integer, Float, DateTime, ForeignKey
from sqlalchemy.sql import func

from src.database.connection import Base


class BatteryTelemetry(Base):
    __tablename__ = "battery_telemetry"

    id = Column(Integer, primary_key=True, index=True)

    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=False)

    voltage_v = Column(Float, nullable=True)
    current_a = Column(Float, nullable=True)
    temperature_c = Column(Float, nullable=True)

    soc_percentage = Column(Float, nullable=True)
    discharge_capacity_ah = Column(Float, nullable=True)

    cycle_count = Column(Integer, nullable=True)

    recorded_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )
