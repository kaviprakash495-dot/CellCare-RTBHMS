from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import hashlib
import os
import unittest

from fastapi.testclient import TestClient

from src.database.connection import SessionLocal
from src.database.models import (
    BatteryHealth,
    BatteryTelemetry,
    Dealership,
    User,
    UserSession,
    Vehicle,
)
from src.main import app


class TestPhase7SecurityAndWorkflows(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def test_health_and_security_headers(self):
        res = self.client.get("/health")
        self.assertEqual(res.status_code, 200, res.text)
        body = res.json()
        self.assertEqual(body["status"], "healthy")
        self.assertEqual(body["database"], "connected")
        self.assertEqual(body["ml_models"], "ready")

        self.assertEqual(res.headers.get("X-Content-Type-Options"), "nosniff")
        self.assertEqual(res.headers.get("X-Frame-Options"), "DENY")
        self.assertEqual(
            res.headers.get("Referrer-Policy"), "strict-origin-when-cross-origin"
        )

    def test_argon2_token_hashing_expiry_and_revocation(self):
        email = "p7_sec_owner@cellcare.local"
        password = "StrongPass#2026"

        reg = self.client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Phase Seven Owner",
                "email": email,
                "password": password,
                "role": "owner",
            },
        )
        self.assertEqual(reg.status_code, 201, reg.text)
        raw_token = reg.json()["access_token"]
        user_id = reg.json()["user"]["id"]

        db = SessionLocal()
        try:
            user = db.query(User).filter(User.id == user_id).first()
            self.assertIsNotNone(user)
            self.assertTrue(user.password_hash.startswith("$argon2"))
            self.assertNotIn(password, user.password_hash)

            expected_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
            sess = (
                db.query(UserSession)
                .filter(UserSession.user_id == user_id)
                .first()
            )
            self.assertIsNotNone(sess)
            self.assertNotEqual(sess.token, raw_token)
            self.assertEqual(sess.token, expected_hash)

            # Force expiry and verify 401
            sess.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
            db.commit()

            expired_res = self.client.get(
                "/api/v1/auth/me",
                headers={"Authorization": f"Bearer {raw_token}"},
            )
            self.assertEqual(expired_res.status_code, 401)

            # Re-login and verify logout revokes token
            login_res = self.client.post(
                "/api/v1/auth/login",
                json={"email": email, "password": password},
            )
            self.assertEqual(login_res.status_code, 200)
            fresh_token = login_res.json()["access_token"]

            out_res = self.client.post(
                "/api/v1/auth/logout",
                headers={"Authorization": f"Bearer {fresh_token}"},
            )
            self.assertEqual(out_res.status_code, 200)
            self.assertEqual(
                self.client.get(
                    "/api/v1/auth/me",
                    headers={"Authorization": f"Bearer {fresh_token}"},
                ).status_code,
                401,
            )
        finally:
            db.query(User).filter(User.email == email).delete()
            db.commit()
            db.close()

    def test_end_to_end_owner_and_dealership_workflows(self):
        # 1. Owner E2E workflow
        owner_email = "p7_e2e_owner@cellcare.local"
        dlr_email = "p7_e2e_dlr@cellcare.local"

        reg_o = self.client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "E2E Owner",
                "email": owner_email,
                "password": "password123",
                "role": "owner",
            },
        )
        self.assertEqual(reg_o.status_code, 201)
        tok_o = reg_o.json()["access_token"]

        headers_o = {"Authorization": f"Bearer {tok_o}"}
        self.assertEqual(self.client.get("/api/v1/auth/me", headers=headers_o).status_code, 200)
        self.assertEqual(self.client.get("/api/v1/auth/vehicles", headers=headers_o).status_code, 200)
        for path in [
            "/api/v1/battery-health/1",
            "/api/v1/telemetry/1",
            "/api/v1/battery-health/1/analytics",
            "/api/v1/predictions/1",
            "/api/v1/intelligence/1",
        ]:
            self.assertEqual(
                self.client.get(path, headers=headers_o).status_code,
                200,
                f"Owner E2E failed on {path}",
            )

        # 2. Dealership E2E workflow
        reg_d = self.client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "E2E Service Lead",
                "email": dlr_email,
                "password": "password123",
                "role": "dealership",
                "dealership_name": "P7 Service Hub",
                "dealership_code": "P7-SVC-01",
            },
        )
        self.assertEqual(reg_d.status_code, 201)
        tok_d = reg_d.json()["access_token"]
        headers_d = {"Authorization": f"Bearer {tok_d}"}

        db = SessionLocal()
        created_vid = None
        try:
            v_res = self.client.post(
                "/api/v1/dealership/vehicles",
                headers=headers_d,
                json={
                    "manufacturer": "E2E Motors",
                    "model": "Pro Fleet EV",
                    "battery_capacity_kwh": 62.0,
                    "registration_number": "P7-E2E-001",
                },
            )
            self.assertEqual(v_res.status_code, 201)
            created_vid = v_res.json()["id"]

            # Post telemetry as dealership for created vehicle
            post_tel = self.client.post(
                "/api/v1/telemetry/",
                headers=headers_d,
                json={
                    "vehicle_id": created_vid,
                    "voltage_v": 395.0,
                    "current_a": -24.0,
                    "temperature_c": 31.0,
                    "soc_percentage": 68.0,
                    "discharge_capacity_ah": 92.0,
                    "cycle_count": 45,
                },
            )
            self.assertEqual(post_tel.status_code, 200)

            ov = self.client.get("/api/v1/dealership/overview", headers=headers_d)
            self.assertEqual(ov.status_code, 200)
            self.assertEqual(ov.json()["summary"]["total_vehicles"], 1)
            self.assertEqual(ov.json()["summary"]["connected_vehicles"], 1)

            det = self.client.get(
                f"/api/v1/dealership/vehicles/{created_vid}",
                headers=headers_d,
            )
            self.assertEqual(det.status_code, 200)
            self.assertEqual(det.json()["vehicle"]["soc_percentage"], 68.0)
        finally:
            if created_vid:
                db.query(BatteryTelemetry).filter(
                    BatteryTelemetry.vehicle_id == created_vid
                ).delete(synchronize_session=False)
                db.query(BatteryHealth).filter(
                    BatteryHealth.vehicle_id == created_vid
                ).delete(synchronize_session=False)
                db.query(Vehicle).filter(Vehicle.id == created_vid).delete(
                    synchronize_session=False
                )
            db.query(User).filter(
                User.email.in_([owner_email, dlr_email])
            ).delete(synchronize_session=False)
            db.query(Dealership).filter(Dealership.code == "P7-SVC-01").delete(
                synchronize_session=False
            )
            db.commit()
            db.close()

    def test_rate_limiter_returns_429_when_threshold_exceeded(self):
        prev_limit = os.environ.get("RATE_LIMIT_AUTH_PER_MIN")
        os.environ["RATE_LIMIT_AUTH_PER_MIN"] = "3"
        try:
            statuses = []
            for _ in range(5):
                r = self.client.post(
                    "/api/v1/auth/login",
                    json={"email": "nonexistent@cellcare.local", "password": "wrong"},
                )
                statuses.append(r.status_code)
            self.assertIn(429, statuses)
        finally:
            if prev_limit is None:
                os.environ.pop("RATE_LIMIT_AUTH_PER_MIN", None)
            else:
                os.environ["RATE_LIMIT_AUTH_PER_MIN"] = prev_limit

    def test_concurrent_multi_user_read_requests(self):
        endpoints = [
            "/health",
            "/api/v1/battery-health/1",
            "/api/v1/battery-health/1/analytics",
            "/api/v1/telemetry/1",
            "/api/v1/predictions/1",
            "/api/v1/intelligence/1",
        ]

        def fetch(url):
            local_client = TestClient(app)
            return local_client.get(url).status_code

        urls = endpoints * 4  # 24 concurrent requests
        with ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(fetch, urls))

        self.assertTrue(all(code == 200 for code in results), f"Statuses: {results}")


if __name__ == "__main__":
    unittest.main()
