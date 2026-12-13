from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
import unittest

from fastapi.testclient import TestClient

from src.analytics.advanced_intelligence import (
    compute_battery_lifetime,
    compute_charging_intelligence,
    compute_predictive_maintenance,
    compute_range_and_efficiency,
    compute_regenerative_braking,
    compute_thermal_management,
)
from src.database.connection import SessionLocal
from src.database.models import Vehicle
from src.main import app


class TestPhase5IntelligenceMath(unittest.TestCase):
    def test_range_and_efficiency_pack_energy_without_fake_range(self):
        vehicle = SimpleNamespace(id=1, battery_capacity_kwh=30.0)
        health = SimpleNamespace(soh_percentage=85.0)
        telemetry = [
            SimpleNamespace(soc_percentage=78.0, voltage_v=380.0, current_a=20.0)
        ]
        res = compute_range_and_efficiency(vehicle, telemetry, health)
        self.assertEqual(res["usable_capacity_kwh"], 25.5)
        self.assertEqual(res["available_energy_kwh"], 19.89)
        self.assertEqual(res["instantaneous_power_kw"], 7.6)
        self.assertFalse(res["range_estimation"]["available"])
        self.assertIsNone(res["range_estimation"]["estimated_range_km"])

    def test_charging_intelligence_detects_real_sessions_only(self):
        t0 = datetime(2026, 12, 10, 9, 0, tzinfo=timezone.utc)
        discharge_only = [
            SimpleNamespace(
                id=1, recorded_at=t0, voltage_v=380.0, current_a=25.0, soc_percentage=78.0
            ),
            SimpleNamespace(
                id=2,
                recorded_at=t0 + timedelta(minutes=10),
                voltage_v=379.0,
                current_a=24.0,
                soc_percentage=76.0,
            ),
        ]
        none_res = compute_charging_intelligence(discharge_only)
        self.assertFalse(none_res["has_charging_sessions"])
        self.assertEqual(none_res["sessions"], [])

        # 30-minute charging session at 400 V, -25 A (10.0 kW) -> 5.0 kWh
        charging_records = [
            SimpleNamespace(
                id=1, recorded_at=t0, voltage_v=400.0, current_a=-25.0, soc_percentage=50.0
            ),
            SimpleNamespace(
                id=2,
                recorded_at=t0 + timedelta(minutes=30),
                voltage_v=400.0,
                current_a=-25.0,
                soc_percentage=66.0,
            ),
        ]
        chg_res = compute_charging_intelligence(charging_records)
        self.assertTrue(chg_res["has_charging_sessions"])
        self.assertEqual(chg_res["current_charging_status"], "charging")
        self.assertEqual(chg_res["summary"]["total_sessions"], 1)
        self.assertEqual(chg_res["sessions"][0]["duration_minutes"], 30.0)
        self.assertEqual(chg_res["sessions"][0]["soc_gained_percentage"], 16.0)
        self.assertEqual(chg_res["sessions"][0]["avg_power_kw"], 10.0)
        self.assertEqual(chg_res["sessions"][0]["energy_delivered_kwh"], 5.0)
        self.assertEqual(chg_res["sessions"][0]["charge_type"], "medium_ac")

    def test_regenerative_braking_unavailable_without_speed_sensors(self):
        t0 = datetime(2026, 12, 10, 9, 0, tzinfo=timezone.utc)
        records = [
            SimpleNamespace(id=1, recorded_at=t0, current_a=-15.0),
        ]
        regen = compute_regenerative_braking(records)
        self.assertFalse(regen["available"])
        self.assertIsNone(regen["recovered_energy_kwh"])
        self.assertEqual(regen["observed_negative_current_samples"], 1)

    def test_thermal_management_and_predictive_maintenance(self):
        t0 = datetime(2026, 12, 10, 9, 0, tzinfo=timezone.utc)
        records = [
            SimpleNamespace(
                id=i + 1,
                recorded_at=t0 + timedelta(minutes=i),
                voltage_v=380.0,
                current_a=20.0,
                temperature_c=temp,
                soc_percentage=75.0,
                cycle_count=120,
                discharge_capacity_ah=85.0,
            )
            for i, temp in enumerate([30.0, 31.0, 30.5, 31.5, 47.0])
        ]
        health = [
            SimpleNamespace(
                id=1,
                calculated_at=t0,
                soh_percentage=85.0,
                measured_capacity_ah=85.0,
                reference_capacity_ah=100.0,
            )
        ]

        therm = compute_thermal_management(records)
        self.assertTrue(therm["has_data"])
        self.assertEqual(therm["summary"]["variation_c"], 17.0)
        self.assertEqual(therm["exposure_bands"]["high_gt_45c"], 1)
        self.assertIn("High battery temperature", therm["thermal_warnings"])
        self.assertFalse(therm["cooling_system_status"]["control_capable"])

        pm = compute_predictive_maintenance(records, health)
        self.assertEqual(pm["degradation_risk"], "moderate")
        self.assertGreater(pm["anomaly_count"], 0)
        self.assertFalse(pm["dtc_status"]["available"])
        self.assertEqual(pm["dtc_status"]["confirmed_faults"], [])

        life = compute_battery_lifetime(health, records)
        self.assertEqual(life["thermal_exposure"]["high_temp_samples_gt_45c"], 1)
        self.assertTrue(life["experimental_ml_forecast"]["available"])


class TestPhase5IntelligenceAPI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def test_intelligence_endpoint_and_missing_states(self):
        res = self.client.get("/api/v1/intelligence/1")
        self.assertEqual(res.status_code, 200, res.text)
        data = res.json()
        self.assertEqual(data["data_source"], "simulated_prototype_telemetry")
        self.assertFalse(data["range_efficiency"]["range_estimation"]["available"])
        self.assertFalse(data["charging_intelligence"]["has_charging_sessions"])
        self.assertFalse(data["regenerative_braking"]["available"])
        self.assertTrue(data["thermal_management"]["has_data"])
        self.assertFalse(data["thermal_management"]["cooling_system_status"]["control_capable"])
        self.assertFalse(data["predictive_maintenance"]["dtc_status"]["available"])

        # Verify Phase 4 prediction endpoints still work
        pred = self.client.get("/api/v1/predictions/1")
        self.assertEqual(pred.status_code, 200)
        info = self.client.get("/api/v1/predictions/model-info")
        self.assertEqual(info.status_code, 200)

        # Missing vehicle
        self.assertEqual(self.client.get("/api/v1/intelligence/999999").status_code, 404)

        # Empty-telemetry vehicle
        db = SessionLocal()
        temp_v = Vehicle(
            manufacturer="TEST",
            model="Empty Intel EV",
            battery_capacity_kwh=45.0,
            registration_number="TEST-INTEL-001",
        )
        db.add(temp_v)
        db.commit()
        db.refresh(temp_v)
        vid = temp_v.id
        db.close()

        try:
            empty_res = self.client.get(f"/api/v1/intelligence/{vid}")
            self.assertEqual(empty_res.status_code, 200)
            ebody = empty_res.json()
            self.assertFalse(ebody["thermal_management"]["has_data"])
            self.assertFalse(ebody["charging_intelligence"]["has_charging_sessions"])
            self.assertFalse(ebody["predictive_maintenance"]["has_data"])
        finally:
            db = SessionLocal()
            db.query(Vehicle).filter(Vehicle.id == vid).delete()
            db.commit()
            db.close()


if __name__ == "__main__":
    unittest.main()
