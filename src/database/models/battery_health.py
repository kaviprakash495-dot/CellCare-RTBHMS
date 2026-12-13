from sqlalchemy import Column, Integer, Float, DateTime, ForeignKey
from sqlalchemy.sql import func

from src.database.connection import Base


class BatteryHealth(Base):
    __tablename__ = "battery_health"

    id = Column(Integer, primary_key=True, index=True)

    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=False)

    soh_percentage = Column(Float, nullable=False)
    measured_capacity_ah = Column(Float, nullable=False)
    reference_capacity_ah = Column(Float, nullable=False)

    calculated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),

   nullable=False
    )
