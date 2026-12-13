import os
import unittest

import pandas as pd
from fastapi.testclient import TestClient

from src.database.connection import SessionLocal
from src.database.models import Vehicle
from src.main import app
from src.ml.predictor import METADATA_PATH, SOH_MODEL_PATH, DEGRADATION_MODEL_PATH
from src.ml.train_models import LAB_SOH_FEATURES, PROCESSED_CSV_PATH


class TestPhase4MLPipeline(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def test_processed_dataset_and_anti_leakage(self):
        self.assertTrue(os.path.exists(PROCESSED_CSV_PATH))
        df = pd.read_csv(PROCESSED_CSV_PATH)
        self.assertEqual(sorted(df["cell_id"].unique().tolist()), ["CS2_35", "CS2_36", "CS2_37", "CS2_38"])
        self.assertEqual(int(df.isna().sum().sum()), 0)
        self.assertNotIn("discharge_capacity_ah", LAB_SOH_FEATURES)
        self.assertNotIn("cycle_number", LAB_SOH_FEATURES)

    def test_saved_artifacts_exist(self):
        self.assertTrue(os.path.exists(SOH_MODEL_PATH))
        self.assertTrue(os.path.exists(DEGRADATION_MODEL_PATH))
        self.assertTrue(os.path.exists(METADATA_PATH))

    def test_model_info_and_lab_soh_inference(self):
        info_res = self.client.get("/api/v1/predictions/model-info")
        self.assertEqual(info_res.status_code, 200, info_res.text)
        info = info_res.json()
        self.assertEqual(info["status"], "ready")
        self.assertIn("soh_prediction_model", info["metadata"])
        self.assertIn("degradation_forecast_model", info["metadata"])
        self.assertGreater(len(info["metadata"]["limitations"]), 0)

        df = pd.read_csv(PROCESSED_CSV_PATH)
        sample = df.iloc[50]
        payload = {col: float(sample[col]) for col in LAB_SOH_FEATURES}
        pred_res = self.client.post("/api/v1/predictions/soh-lab", json=payload)
        self.assertEqual(pred_res.status_code, 200, pred_res.text)
        pred_json = pred_res.json()
        self.assertAlmostEqual(
            pred_json["predicted_soh_percentage"],
            float(sample["soh_percentage"]),
            delta=8.0,
        )
        self.assertIn("confidence_interval", pred_json)

    def test_vehicle_prediction_endpoint_and_unavailable_states(self):
        res = self.client.get("/api/v1/predictions/1")
        self.assertEqual(res.status_code, 200, res.text)
        data = res.json()
        self.assertEqual(data["measured_state"]["soh_percentage"], 85.0)
        self.assertEqual(data["measured_state"]["telemetry_source"], "simulated_prototype_telemetry")
        self.assertTrue(data["forecast"]["available"])
        self.assertTrue(data["forecast"]["experimental"])
        self.assertGreater(len(data["forecast"]["forecast_series"]), 0)
        self.assertIn("NOT a guaranteed battery replacement date", data["forecast"]["experimental_rul"]["disclaimer"])

        missing = self.client.get("/api/v1/predictions/999999")
        self.assertEqual(missing.status_code, 404)

        # Vehicle without telemetry/health should return available=False cleanly
        db = SessionLocal()
        temp_v = Vehicle(
            manufacturer="TEST",
            model="No Data EV",
            battery_capacity_kwh=50.0,
            registration_number="TEST-NODATA-001",
        )
        db.add(temp_v)
        db.commit()
        db.refresh(temp_v)
        vid = temp_v.id
        db.close()

        try:
            empty_res = self.client.get(f"/api/v1/predictions/{vid}")
            self.assertEqual(empty_res.status_code, 200)
            self.assertFalse(empty_res.json()["forecast"]["available"])
        finally:
            db = SessionLocal()
            db.query(Vehicle).filter(Vehicle.id == vid).delete()
            db.commit()
            db.close()


if __name__ == "__main__":
    unittest.main()
