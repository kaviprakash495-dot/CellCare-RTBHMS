from datetime import datetime, timezone
from types import SimpleNamespace
import unittest

from fastapi.testclient import TestClient

from src.analytics.fleet_analytics import compute_fleet_overview
from src.database.connection import SessionLocal
from src.database.models import BatteryHealth, BatteryTelemetry, Dealership, User, Vehicle
from src.main import app


class TestPhase6FleetCalculations(unittest.TestCase):
    def test_fleet_overview_with_known_data_and_unavailable_vehicle(self):
        t0 = datetime(2026, 12, 10, 10, 0, tzinfo=timezone.utc)
        dlr = SimpleNamespace(id=1, name="Test Service", code="TST-01", location="City")

        v1 = SimpleNamespace(
            id=1, manufacturer="EV", model="Healthy", battery_capacity_kwh=50.0, registration_number="REG-1"
        )
        t1 = [
            SimpleNamespace(
                id=1, recorded_at=t0, voltage_v=390.0, current_a=15.0, temperature_c=28.0, soc_percentage=80.0, cycle_count=40
            )
        ]
        h1 = [
            SimpleNamespace(
                id=1, calculated_at=t0, soh_percentage=92.0, measured_capacity_ah=92.0, reference_capacity_ah=100.0
            )
        ]

        v2 = SimpleNamespace(
            id=2, manufacturer="EV", model="WarnHeat", battery_capacity_kwh=60.0, registration_number="REG-2"
        )
        t2 = [
            SimpleNamespace(
                id=2, recorded_at=t0, voltage_v=370.0, current_a=20.0, temperature_c=48.0, soc_percentage=60.0, cycle_count=310
            )
        ]
        h2 = [
            SimpleNamespace(
                id=2, calculated_at=t0, soh_percentage=76.0, measured_capacity_ah=76.0, reference_capacity_ah=100.0
            )
        ]

        v3 = SimpleNamespace(
            id=3, manufacturer="EV", model="NoTelemetry", battery_capacity_kwh=45.0, registration_number="REG-3"
        )

        overview = compute_fleet_overview(dlr, [(v1, t1, h1), (v2, t2, h2), (v3, [], [])])
        self.assertEqual(overview["summary"]["total_vehicles"], 3)
        self.assertEqual(overview["summary"]["connected_vehicles"], 2)
        self.assertEqual(overview["summary"]["unavailable_telemetry_vehicles"], 1)
        self.assertEqual(overview["summary"]["normal_vehicles"], 1)
        self.assertEqual(overview["summary"]["attention_required_vehicles"], 1)
        self.assertEqual(overview["summary"]["critical_alerts_count"], 2)
        self.assertEqual(overview["fleet_soc_summary"]["avg"], 70.0)
        self.assertEqual(overview["fleet_soh_summary"]["avg"], 84.0)


class TestPhase6RoleBasedAccessAndAPI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def test_cross_account_owner_and_dealership_isolation(self):
        # Register Owner A, Owner B, Dealership 1, Dealership 2
        reg_oa = self.client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Owner Alpha",
                "email": "p6_owner_a@cellcare.local",
                "password": "password123",
                "role": "owner",
            },
        )
        self.assertEqual(reg_oa.status_code, 201, reg_oa.text)
        token_oa = reg_oa.json()["access_token"]
        id_oa = reg_oa.json()["user"]["id"]

        reg_ob = self.client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Owner Beta",
                "email": "p6_owner_b@cellcare.local",
                "password": "password123",
                "role": "owner",
            },
        )
        self.assertEqual(reg_ob.status_code, 201, reg_ob.text)
        token_ob = reg_ob.json()["access_token"]
        id_ob = reg_ob.json()["user"]["id"]

        reg_d1 = self.client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Service Lead One",
                "email": "p6_dlr_1@cellcare.local",
                "password": "password123",
                "role": "dealership",
                "dealership_name": "Dealership One",
                "dealership_code": "P6-DLR-1",
            },
        )
        self.assertEqual(reg_d1.status_code, 201, reg_d1.text)
        token_d1 = reg_d1.json()["access_token"]
        dlr1_id = reg_d1.json()["user"]["dealership_id"]

        reg_d2 = self.client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Service Lead Two",
                "email": "p6_dlr_2@cellcare.local",
                "password": "password123",
                "role": "dealership",
                "dealership_name": "Dealership Two",
                "dealership_code": "P6-DLR-2",
            },
        )
        self.assertEqual(reg_d2.status_code, 201, reg_d2.text)
        token_d2 = reg_d2.json()["access_token"]
        dlr2_id = reg_d2.json()["user"]["dealership_id"]

        db = SessionLocal()
        created_vids = []
        try:
            va = Vehicle(
                manufacturer="OwnerA",
                model="Sedan",
                battery_capacity_kwh=50.0,
                registration_number="P6-OWN-A",
                owner_user_id=id_oa,
            )
            vb = Vehicle(
                manufacturer="OwnerB",
                model="Hatch",
                battery_capacity_kwh=40.0,
                registration_number="P6-OWN-B",
                owner_user_id=id_ob,
            )
            vc = Vehicle(
                manufacturer="FleetOne",
                model="SUV",
                battery_capacity_kwh=65.0,
                registration_number="P6-DLR1-C",
                dealership_id=dlr1_id,
            )
            vd = Vehicle(
                manufacturer="FleetTwo",
                model="Van",
                battery_capacity_kwh=75.0,
                registration_number="P6-DLR2-D",
                dealership_id=dlr2_id,
            )
            db.add_all([va, vb, vc, vd])
            db.commit()
            for v in [va, vb, vc, vd]:
                db.refresh(v)
                created_vids.append(v.id)

            # Attach telemetry & health to va and vc
            db.add_all(
                [
                    BatteryTelemetry(
                        vehicle_id=va.id,
                        voltage_v=390.0,
                        current_a=12.0,
                        temperature_c=29.0,
                        soc_percentage=82.0,
                        discharge_capacity_ah=90.0,
                        cycle_count=35,
                    ),
                    BatteryHealth(
                        vehicle_id=va.id,
                        soh_percentage=90.0,
                        measured_capacity_ah=90.0,
                        reference_capacity_ah=100.0,
                    ),
                    BatteryTelemetry(
                        vehicle_id=vc.id,
                        voltage_v=375.0,
                        current_a=22.0,
                        temperature_c=47.0,
                        soc_percentage=55.0,
                        discharge_capacity_ah=84.0,
                        cycle_count=150,
                    ),
                    BatteryHealth(
                        vehicle_id=vc.id,
                        soh_percentage=84.0,
                        measured_capacity_ah=84.0,
                        reference_capacity_ah=100.0,
                    ),
                ]
            )
            db.commit()

            # 1. Unauthenticated checks
            self.assertEqual(
                self.client.get("/api/v1/dealership/overview").status_code, 401
            )
            self.assertEqual(
                self.client.get(f"/api/v1/battery-health/{va.id}").status_code, 401
            )

            # 2. Owner A can access VA, cannot access VB or Dealership endpoints
            self.assertEqual(
                self.client.get(
                    f"/api/v1/battery-health/{va.id}",
                    headers={"Authorization": f"Bearer {token_oa}"},
                ).status_code,
                200,
            )
            for ep in [
                f"/api/v1/battery-health/{vb.id}",
                f"/api/v1/telemetry/{vb.id}",
                f"/api/v1/predictions/{vb.id}",
                f"/api/v1/intelligence/{vb.id}",
                "/api/v1/dealership/overview",
                "/api/v1/dealership/vehicles",
                f"/api/v1/dealership/vehicles/{vc.id}",
            ]:
                self.assertEqual(
                    self.client.get(
                        ep, headers={"Authorization": f"Bearer {token_oa}"}
                    ).status_code,
                    403,
                    f"Owner A should be blocked from {ep}",
                )

            # 3. Dealership 1 sees VC only, can register new vehicle, blocked from VD (Dealership 2)
            ov1 = self.client.get(
                "/api/v1/dealership/overview",
                headers={"Authorization": f"Bearer {token_d1}"},
            )
            self.assertEqual(ov1.status_code, 200, ov1.text)
            ov1_data = ov1.json()
            self.assertEqual(ov1_data["summary"]["total_vehicles"], 1)
            self.assertEqual(ov1_data["summary"]["attention_required_vehicles"], 1)
            self.assertEqual(ov1_data["vehicles"][0]["id"], vc.id)

            # Register a vehicle without telemetry into Dealership 1
            created = self.client.post(
                "/api/v1/dealership/vehicles",
                headers={"Authorization": f"Bearer {token_d1}"},
                json={
                    "manufacturer": "FleetOne",
                    "model": "Compact NoData",
                    "battery_capacity_kwh": 35.0,
                    "registration_number": "P6-DLR1-NEW",
                },
            )
            self.assertEqual(created.status_code, 201, created.text)
            created_vids.append(created.json()["id"])

            # Filter unavailable telemetry vehicles
            unavail = self.client.get(
                "/api/v1/dealership/vehicles",
                headers={"Authorization": f"Bearer {token_d1}"},
                params={"status_filter": "unavailable"},
            )
            self.assertEqual(unavail.status_code, 200)
            self.assertEqual(unavail.json()["total"], 1)

            # Individual diagnostics for VC
            det = self.client.get(
                f"/api/v1/dealership/vehicles/{vc.id}",
                headers={"Authorization": f"Bearer {token_d1}"},
            )
            self.assertEqual(det.status_code, 200)
            self.assertEqual(det.json()["vehicle"]["soh_percentage"], 84.0)

            # Cross-dealership isolation: Dealership 1 blocked from VD, Dealership 2 blocked from VC
            self.assertEqual(
                self.client.get(
                    f"/api/v1/dealership/vehicles/{vd.id}",
                    headers={"Authorization": f"Bearer {token_d1}"},
                ).status_code,
                403,
            )
            self.assertEqual(
                self.client.get(
                    f"/api/v1/battery-health/{vc.id}",
                    headers={"Authorization": f"Bearer {token_d2}"},
                ).status_code,
                403,
            )
        finally:
            if created_vids:
                db.query(BatteryTelemetry).filter(
                    BatteryTelemetry.vehicle_id.in_(created_vids)
                ).delete(synchronize_session=False)
                db.query(BatteryHealth).filter(
                    BatteryHealth.vehicle_id.in_(created_vids)
                ).delete(synchronize_session=False)
                db.query(Vehicle).filter(Vehicle.id.in_(created_vids)).delete(
                    synchronize_session=False
                )
            db.query(User).filter(
                User.email.in_(
                    [
                        "p6_owner_a@cellcare.local",
                        "p6_owner_b@cellcare.local",
                        "p6_dlr_1@cellcare.local",
                        "p6_dlr_2@cellcare.local",
                    ]
                )
            ).delete(synchronize_session=False)
            db.query(Dealership).filter(
                Dealership.code.in_(["P6-DLR-1", "P6-DLR-2"])
            ).delete(synchronize_session=False)
            db.commit()
            db.close()


if __name__ == "__main__":
    unittest.main()
