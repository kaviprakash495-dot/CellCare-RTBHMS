from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
import unittest

from fastapi.testclient import TestClient

from src.analytics.soh_calculator import calculate_soh
from src.analytics.telemetry_analytics import (
    classify_current_direction,
    compute_instantaneous_power_kw,
    compute_metric_summary,
    compute_soc_analytics,
    compute_soh_analytics,
    compute_telemetry_analytics,
)
from src.database.connection import SessionLocal
from src.database.models import Vehicle
from src.main import app


class TestBatteryAnalyticsMath(unittest.TestCase):
    def test_metric_summary_with_known_values(self):
        summary = compute_metric_summary([10.0, None, 20.0, 30.0])
        self.assertEqual(summary["count"], 3)
        self.assertEqual(summary["latest"], 30.0)
        self.assertEqual(summary["min"], 10.0)
        self.assertEqual(summary["max"], 30.0)
        self.assertEqual(summary["avg"], 20.0)
        self.assertEqual(summary["delta"], 20.0)

    def test_metric_summary_empty_and_single(self):
        empty = compute_metric_summary([None, float("nan")])
        self.assertEqual(empty["count"], 0)
        self.assertIsNone(empty["latest"])
        self.assertIsNone(empty["delta"])

        single = compute_metric_summary([85.0])
        self.assertEqual(single["count"], 1)
        self.assertEqual(single["latest"], 85.0)
        self.assertIsNone(single["delta"])

    def test_instantaneous_power_and_current_direction(self):
        # 400 V * 25 A = 10.0 kW discharging
        self.assertEqual(compute_instantaneous_power_kw(400.0, 25.0), 10.0)
        self.assertEqual(classify_current_direction(25.0), "discharging")
        # 400 V * -15 A = -6.0 kW charging
        self.assertEqual(compute_instantaneous_power_kw(400.0, -15.0), -6.0)
        self.assertEqual(classify_current_direction(-15.0), "charging")
        self.assertEqual(classify_current_direction(0.1), "idle")
        self.assertEqual(classify_current_direction(None), "unavailable")
        self.assertIsNone(compute_instantaneous_power_kw(None, 25.0))

    def test_soc_analytics_charging_and_discharging_transitions(self):
        t0 = datetime(2026, 12, 10, 10, 0, tzinfo=timezone.utc)
        records = [
            SimpleNamespace(
                id=1,
                recorded_at=t0,
                soc_percentage=60.0,
                voltage_v=375.0,
                current_a=-20.0,
                temperature_c=29.0,
                cycle_count=100,
                discharge_capacity_ah=85.0,
            ),
            SimpleNamespace(
                id=2,
                recorded_at=t0 + timedelta(minutes=15),
                soc_percentage=72.0,
                voltage_v=382.0,
                current_a=-18.0,
                temperature_c=31.0,
                cycle_count=100,
                discharge_capacity_ah=85.0,
            ),
            SimpleNamespace(
                id=3,
                recorded_at=t0 + timedelta(minutes=30),
                soc_percentage=68.0,
                voltage_v=378.0,
                current_a=30.0,
                temperature_c=33.0,
                cycle_count=101,
                discharge_capacity_ah=84.5,
            ),
        ]

        soc = compute_soc_analytics(records)
        self.assertTrue(soc["has_data"])
        self.assertTrue(soc["has_trend"])
        self.assertEqual(soc["summary"]["latest"], 68.0)
        self.assertEqual(soc["summary"]["min"], 60.0)
        self.assertEqual(soc["summary"]["max"], 72.0)
        self.assertEqual(soc["summary"]["avg"], 66.67)
        self.assertEqual(soc["summary"]["delta"], 8.0)
        self.assertEqual(soc["current_state"], "discharging")
        self.assertEqual(soc["transitions"]["charging_steps"], 1)
        self.assertEqual(soc["transitions"]["discharging_steps"], 1)
        self.assertEqual(soc["series"][1]["soc_delta"], 12.0)
        self.assertEqual(soc["series"][2]["soc_delta"], -4.0)

        tel = compute_telemetry_analytics(records)
        self.assertEqual(tel["record_count"], 3)
        self.assertEqual(tel["warning_record_count"], 0)
        self.assertEqual(tel["voltage_v"]["avg"], 378.33)
        self.assertEqual(tel["temperature_c"]["max"], 33.0)
        self.assertEqual(tel["cycle_count"]["delta"], 1.0)

    def test_soh_analytics_matches_soh_calculator(self):
        t0 = datetime(2026, 12, 1, 10, 0, tzinfo=timezone.utc)
        health_rows = [
            SimpleNamespace(
                id=1,
                calculated_at=t0,
                soh_percentage=90.0,
                measured_capacity_ah=90.0,
                reference_capacity_ah=100.0,
            ),
            SimpleNamespace(
                id=2,
                calculated_at=t0 + timedelta(days=7),
                soh_percentage=85.0,
                measured_capacity_ah=85.0,
                reference_capacity_ah=100.0,
            ),
        ]
        soh = compute_soh_analytics(health_rows, [])
        self.assertTrue(soh["has_data"])
        self.assertTrue(soh["has_trend"])
        self.assertEqual(soh["latest_soh_percentage"], calculate_soh(85.0, 100.0))
        self.assertEqual(soh["degradation_percentage"], 15.0)
        self.assertEqual(soh["capacity_loss_ah"], 15.0)
        self.assertEqual(soh["historical_change_percentage"], -5.0)
        self.assertEqual(soh["reference_capacity_ah"], 100.0)


class TestBatteryAnalyticsAPI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def test_existing_and_new_analytics_endpoints_for_vehicle_1(self):
        summary = self.client.get("/api/v1/battery-health/1")
        self.assertEqual(summary.status_code, 200)
        summary_json = summary.json()
        self.assertEqual(summary_json["soh_percentage"], 85.0)
        self.assertEqual(summary_json["reference_capacity_ah"], 100.0)

        analytics = self.client.get("/api/v1/battery-health/1/analytics")
        self.assertEqual(analytics.status_code, 200)
        payload = analytics.json()
        self.assertEqual(payload["data_source"], "simulated_prototype_telemetry")
        self.assertFalse(payload["range_estimation"]["available"])
        self.assertIsNone(payload["range_estimation"]["estimated_range_km"])
        self.assertEqual(payload["soh_analytics"]["latest_soh_percentage"], 85.0)
        self.assertFalse(payload["soh_analytics"]["has_trend"])
        self.assertGreater(payload["telemetry_analytics"]["record_count"], 0)

    def test_missing_vehicle_and_invalid_date_range(self):
        missing = self.client.get("/api/v1/battery-health/999999/analytics")
        self.assertEqual(missing.status_code, 404)

        inverted = self.client.get(
            "/api/v1/battery-health/1/analytics",
            params={
                "start_date": "2026-12-10T12:00:00Z",
                "end_date": "2026-12-09T12:00:00Z",
            },
        )
        self.assertEqual(inverted.status_code, 422)

    def test_empty_telemetry_state_for_vehicle_without_records(self):
        db = SessionLocal()
        temp_vehicle = Vehicle(
            manufacturer="TEST",
            model="Empty Telemetry EV",
            battery_capacity_kwh=40.0,
            registration_number="TEST-EMPTY-001",
        )
        db.add(temp_vehicle)
        db.commit()
        db.refresh(temp_vehicle)
        vid = temp_vehicle.id
        db.close()

        try:
            res = self.client.get(f"/api/v1/battery-health/{vid}/analytics")
            self.assertEqual(res.status_code, 200)
            body = res.json()
            self.assertFalse(body["soc_analytics"]["has_data"])
            self.assertFalse(body["soh_analytics"]["has_data"])
            self.assertFalse(body["telemetry_analytics"]["has_data"])
            self.assertEqual(body["telemetry_analytics"]["record_count"], 0)
        finally:
            db = SessionLocal()
            db.query(Vehicle).filter(Vehicle.id == vid).delete()
            db.commit()
            db.close()


if __name__ == "__main__":
    unittest.main()
