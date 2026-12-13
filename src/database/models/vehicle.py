from sqlalchemy import Column, Integer, String, Float, DateTime, ForeignKey
from sqlalchemy.sql import func

from src.database.connection import Base


class Vehicle(Base):
    __tablename__ = "vehicles"

    id = Column(Integer, primary_key=True, index=True)
    manufacturer = Column(String(100), nullable=False)
    model = Column(String(100), nullable=False)
    battery_capacity_kwh = Column(Float, nullable=False)
    registration_number = Column(String(50), unique=True, nullable=True)
    owner_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    dealership_id = Column(Integer, ForeignKey("dealerships.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
