from sqlalchemy import Column, DateTime, Integer, String
from sqlalchemy.sql import func

from src.database.connection import Base


class Dealership(Base):
    __tablename__ = "dealerships"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(140), nullable=False)
    code = Column(String(50), unique=True, index=True, nullable=False)
    location = Column(String(140), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
