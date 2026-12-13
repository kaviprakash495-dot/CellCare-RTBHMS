
from datetime import datetime, timedelta, timezone
import hashlib
import secrets
from typing import Literal

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from src.database.connection import get_db
from src.database.models.dealership import Dealership
from src.database.models.user import User, UserSession
from src.database.models.vehicle import Vehicle


router = APIRouter(
    prefix="/api/v1/auth",
    tags=["Authentication"],
)

password_hasher = PasswordHasher()
SESSION_TTL_DAYS = 7

# Swagger-compatible Bearer authentication
bearer_scheme = HTTPBearer(auto_error=False)


class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)
    role: Literal["owner", "dealership"] = "owner"
    primary_vehicle_id: int | None = None
    dealership_id: int | None = None
    dealership_name: str | None = Field(default=None, max_length=140)
    dealership_code: str | None = Field(default=None, max_length=50)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)


def _serialize_user(user: User, db: Session | None = None) -> dict:
    dealership_name = None

    if db is not None and user.dealership_id is not None:
        dealership = (
            db.query(Dealership)
            .filter(Dealership.id == user.dealership_id)
            .first()
        )

        if dealership:
            dealership_name = dealership.name

    return {
        "id": user.id,
        "full_name": user.full_name,
        "email": user.email,
        "role": user.role,
        "primary_vehicle_id": user.primary_vehicle_id,
        "dealership_id": user.dealership_id,
        "dealership_name": dealership_name,
        "created_at": user.created_at,
    }


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _create_session(db: Session, user_id: int) -> str:
    now = datetime.now(timezone.utc)

    # Prune expired sessions opportunistically
    db.query(UserSession).filter(
        UserSession.expires_at <= now
    ).delete(synchronize_session=False)

    raw_token = secrets.token_urlsafe(32)
    expires_at = now + timedelta(days=SESSION_TTL_DAYS)

    session = UserSession(
        token=_hash_token(raw_token),
        user_id=user_id,
        expires_at=expires_at,
    )

    db.add(session)
    db.commit()

    return raw_token


def _resolve_user_from_token(token: str, db: Session) -> User:
    token_hash = _hash_token(token)

    session = (
        db.query(UserSession)
        .filter(UserSession.token == token_hash)
        .first()
    )

    if not session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session not found or signed out",
        )

    now = datetime.now(timezone.utc)
    expires_at = session.expires_at

    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)

    if expires_at <= now:
        db.delete(session)
        db.commit()

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired",
        )

    user = db.query(User).filter(
        User.id == session.user_id
    ).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User profile not found",
        )

    return user


# Required authentication dependency
def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:

    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )

    token = credentials.credentials

    return _resolve_user_from_token(token, db)


# Optional authentication dependency
def get_optional_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User | None:

    if credentials is None:
        return None

    token = credentials.credentials

    return _resolve_user_from_token(token, db)


def require_dealership_user(
    current_user: User = Depends(get_current_user),
) -> User:

    if current_user.role != "dealership":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Dealership role required to access fleet analytics",
        )

    return current_user


def authorize_vehicle_access(
    vehicle_id: int,
    db: Session,
    current_user: User | None,
) -> Vehicle:

    vehicle = db.query(Vehicle).filter(
        Vehicle.id == vehicle_id
    ).first()

    if not vehicle:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Vehicle not found",
        )

    if current_user is None:
        # Protect account-owned or dealership-assigned vehicles
        # from unauthenticated access
        if (
            vehicle.owner_user_id is not None
            or vehicle.dealership_id is not None
        ):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required to access this vehicle",
            )

        return vehicle

    if current_user.role == "dealership":
        if (
            current_user.dealership_id is None
            or vehicle.dealership_id != current_user.dealership_id
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Vehicle is not assigned to your dealership",
            )

        return vehicle

    # Owner role authorization:
    # strictly own vehicles or unassigned primary vehicle
    if vehicle.owner_user_id is not None:
        if vehicle.owner_user_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not authorized to access another owner's vehicle",
            )

        return vehicle

    if current_user.primary_vehicle_id != vehicle.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Vehicle is not linked to your owner profile",
        )

    return vehicle


# USER REGISTRATION
@router.post("/register", status_code=status.HTTP_201_CREATED)
def register_user(
    payload: RegisterRequest,
    db: Session = Depends(get_db),
):

    normalized_email = payload.email.strip().lower()
    normalized_name = " ".join(payload.full_name.strip().split())

    if (
        "@" not in normalized_email
        or "." not in normalized_email.split("@")[-1]
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please provide a valid email address",
        )

    if len(normalized_name) < 2:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Full name must be at least 2 characters",
        )

    existing = db.query(User).filter(
        User.email == normalized_email
    ).first()

    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )

    vehicle_id = payload.primary_vehicle_id
    dealership_id = payload.dealership_id

    if payload.role == "dealership":
        vehicle_id = None

        if dealership_id is not None:
            dlr = db.query(Dealership).filter(
                Dealership.id == dealership_id
            ).first()

            if not dlr:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Selected dealership not found",
                )

        elif payload.dealership_code:
            code_norm = payload.dealership_code.strip().upper()

            dlr = db.query(Dealership).filter(
                Dealership.code == code_norm
            ).first()

            if not dlr:
                dlr = Dealership(
                    name=(
                        payload.dealership_name
                        or f"Dealership {code_norm}"
                    ).strip(),
                    code=code_norm,
                )

                db.add(dlr)
                db.commit()
                db.refresh(dlr)

            dealership_id = dlr.id

        else:
            auto_code = f"SVC-{secrets.token_hex(3).upper()}"

            dlr = Dealership(
                name=(
                    payload.dealership_name
                    or "CellCare Service Center"
                ).strip(),
                code=auto_code,
            )

            db.add(dlr)
            db.commit()
            db.refresh(dlr)

            dealership_id = dlr.id

    else:
        if vehicle_id is not None:
            vehicle = db.query(Vehicle).filter(
                Vehicle.id == vehicle_id
            ).first()

            if not vehicle:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Selected vehicle not found",
                )

            if vehicle.owner_user_id is not None:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Selected vehicle belongs to another owner",
                )

        else:
            unowned_vehicle = (
                db.query(Vehicle)
                .filter(Vehicle.owner_user_id.is_(None))
                .order_by(Vehicle.id.asc())
                .first()
            )

            vehicle_id = (
                unowned_vehicle.id if unowned_vehicle else None
            )

    user = User(
        full_name=normalized_name,
        email=normalized_email,
        password_hash=password_hasher.hash(payload.password),
        role=payload.role,
        primary_vehicle_id=vehicle_id,
        dealership_id=dealership_id,
    )

    db.add(user)
    db.commit()
    db.refresh(user)

    token = _create_session(db, user.id)

    return {
        "access_token": token,
        "token_type": "bearer",
        "user": _serialize_user(user, db),
    }


# USER LOGIN
@router.post("/login")
def login_user(
    payload: LoginRequest,
    db: Session = Depends(get_db),
):

    normalized_email = payload.email.strip().lower()

    user = db.query(User).filter(
        User.email == normalized_email
    ).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    try:
        password_hasher.verify(
            user.password_hash,
            payload.password,
        )

    except VerifyMismatchError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    token = _create_session(db, user.id)

    return {
        "access_token": token,
        "token_type": "bearer",
        "user": _serialize_user(user, db),
    }


# GET AUTHENTICATED USER PROFILE
@router.get("/me")
def get_authenticated_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _serialize_user(current_user, db)


# GET AUTHORIZED VEHICLES
@router.get("/vehicles")
def get_authorized_vehicles(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):

    if current_user.role == "dealership":
        if current_user.dealership_id is None:
            return []

        vehicles = (
            db.query(Vehicle)
            .filter(
                Vehicle.dealership_id == current_user.dealership_id
            )
            .order_by(Vehicle.id.asc())
            .all()
        )

    else:
        vehicles = (
            db.query(Vehicle)
            .filter(
                (Vehicle.owner_user_id == current_user.id)
                | (
                    (Vehicle.id == current_user.primary_vehicle_id)
                    & (Vehicle.owner_user_id.is_(None))
                )
            )
            .order_by(Vehicle.id.asc())
            .all()
        )

    return [
        {
            "id": v.id,
            "manufacturer": v.manufacturer,
            "model": v.model,
            "battery_capacity_kwh": v.battery_capacity_kwh,
            "registration_number": v.registration_number,
        }
        for v in vehicles
    ]


# USER LOGOUT
@router.post("/logout")
def logout_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
):

    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )

    token = credentials.credentials
    token_hash = _hash_token(token)

    session = db.query(UserSession).filter(
        UserSession.token == token_hash
    ).first()

    if session:
        db.delete(session)
        db.commit()

    return {"message": "Signed out"}
