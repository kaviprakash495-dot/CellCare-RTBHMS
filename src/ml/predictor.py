"""Model loading and experimental SOH/degradation/RUL inference utilities."""

from datetime import datetime, timezone
from functools import lru_cache
import json
import os
from typing import Any

import joblib
import numpy as np
import pandas as pd

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
MODELS_DIR = os.path.join(PROJECT_ROOT, "models")
SOH_MODEL_PATH = os.path.join(MODELS_DIR, "soh_model.joblib")
DEGRADATION_MODEL_PATH = os.path.join(MODELS_DIR, "degradation_forecaster.joblib")
METADATA_PATH = os.path.join(MODELS_DIR, "model_metadata.json")

FORECAST_HORIZONS = [10, 25, 50, 100, 150, 200, 250, 300]
EOL_THRESHOLD_SOH = 80.0


def estimate_rul_from_forecast(
    current_soh: float,
    horizons: np.ndarray,
    predicted_soh: np.ndarray,
    eol_threshold: float = EOL_THRESHOLD_SOH,
) -> dict[str, Any]:
    """Estimate experimental cycles to EOL threshold using forecast trajectory + tail slope."""
    if current_soh <= eol_threshold:
        return {
            "estimated_remaining_cycles": 0,
            "method": "Already at or below 80% SOH threshold",
        }

    cross_idx = np.where(predicted_soh <= eol_threshold)[0]
    if len(cross_idx) > 0:
        idx = int(cross_idx[0])
        if idx == 0:
            # Interpolate between 0 and horizons[0]
            s_prev, s_curr = current_soh, float(predicted_soh[0])
            h_prev, h_curr = 0.0, float(horizons[0])
        else:
            s_prev = float(predicted_soh[idx - 1])
            s_curr = float(predicted_soh[idx])
            h_prev = float(horizons[idx - 1])
            h_curr = float(horizons[idx])

        denom = s_prev - s_curr
        if denom > 1e-6:
            frac = (s_prev - eol_threshold) / denom
            est = h_prev + frac * (h_curr - h_prev)
        else:
            est = h_curr
        return {
            "estimated_remaining_cycles": max(0, round(float(est))),
            "method": "Direct crossing within trained 300-cycle horizon",
        }

    tail_horizon = float(horizons[-1])
    tail_soh = float(predicted_soh[-1])
    avg_fade_per_cycle = max(0.015, (current_soh - tail_soh) / max(1.0, tail_horizon))
    est_cycles = min(1500.0, (current_soh - eol_threshold) / avg_fade_per_cycle)
    return {
        "estimated_remaining_cycles": max(0, round(float(est_cycles))),
        "method": "Experimental tail-slope extrapolation beyond 300-cycle trained horizon",
    }


@lru_cache(maxsize=1)
def load_model_artifacts() -> dict[str, Any]:
    if not (
        os.path.exists(SOH_MODEL_PATH)
        and os.path.exists(DEGRADATION_MODEL_PATH)
        and os.path.exists(METADATA_PATH)
    ):
        raise FileNotFoundError(
            "ML model artifacts are missing. Run `python -m src.ml.train_models` first."
        )

    soh_model = joblib.load(SOH_MODEL_PATH)
    deg_model = joblib.load(DEGRADATION_MODEL_PATH)
    with open(METADATA_PATH, "r", encoding="utf-8") as f:
        metadata = json.load(f)

    return {
        "soh_model": soh_model,
        "degradation_model": deg_model,
        "metadata": metadata,
    }


def predict_lab_cycle_soh(features: dict[str, float | None]) -> dict[str, Any]:
    """Run SOH inference on laboratory single-cell electrical cycle features."""
    artifacts = load_model_artifacts()
    metadata = artifacts["metadata"]
    feature_names = metadata["soh_prediction_model"]["features"]
    rmse = float(metadata["soh_prediction_model"]["cv_metrics"]["rmse"])

    row = {name: features.get(name) for name in feature_names}
    X = pd.DataFrame([row], columns=feature_names)
    pred_soh = float(artifacts["soh_model"].predict(X)[0])
    pred_soh = round(max(0.0, min(110.0, pred_soh)), 2)

    return {
        "predicted_soh_percentage": pred_soh,
        "uncertainty_rmse_percentage": round(rmse, 2),
        "confidence_interval": {
            "lower_soh_percentage": round(max(0.0, pred_soh - rmse), 2),
            "upper_soh_percentage": round(min(110.0, pred_soh + rmse), 2),
        },
        "model_name": metadata["soh_prediction_model"]["selected_model"],
        "predicted_at": datetime.now(timezone.utc).isoformat(),
    }


def forecast_vehicle_degradation(
    current_cycle: int | None,
    current_soh: float | None,
) -> dict[str, Any]:
    """Generate experimental degradation trend and RUL bounds anchored at vehicle cycle & SOH."""
    artifacts = load_model_artifacts()
    metadata = artifacts["metadata"]

    if current_cycle is None or current_soh is None:
        return {
            "available": False,
            "reason": "Current cycle count and recorded SOH are required for experimental forecasting.",
            "predicted_at": datetime.now(timezone.utc).isoformat(),
        }

    deg_model = artifacts["degradation_model"]
    deg_rmse = float(metadata["degradation_forecast_model"]["cv_metrics"]["rmse"])
    rul_mae = metadata["degradation_forecast_model"]["rul_cv_evaluation"].get(
        "mae_cycles"
    )

    horizons = np.array(FORECAST_HORIZONS, dtype=float)
    query = pd.DataFrame(
        {
            "current_cycle": np.full_like(horizons, float(current_cycle)),
            "current_soh": np.full_like(horizons, float(current_soh)),
            "horizon_cycles": horizons,
        }
    )

    raw_preds = deg_model.predict(query)
    # Enforce non-increasing physical fade relative to anchored SOH for monotonic display
    monotonic_preds = np.minimum.accumulate(
        np.clip(np.insert(raw_preds, 0, float(current_soh)), 0.0, 105.0)
    )[1:]

    forecast_series = [
        {
            "horizon_cycles": int(h),
            "target_cycle": int(current_cycle + h),
            "predicted_soh_percentage": round(float(p), 2),
            "lower_bound_percentage": round(max(0.0, float(p) - deg_rmse), 2),
            "upper_bound_percentage": round(min(105.0, float(p) + deg_rmse), 2),
        }
        for h, p in zip(horizons, monotonic_preds)
    ]

    rul_mid = estimate_rul_from_forecast(
        float(current_soh), horizons, monotonic_preds, EOL_THRESHOLD_SOH
    )
    est_cycles = rul_mid["estimated_remaining_cycles"]
    pad = int(round(rul_mae)) if rul_mae is not None else max(50, int(round(est_cycles * 0.35)))

    return {
        "available": True,
        "experimental": True,
        "anchor": {
            "current_cycle": int(current_cycle),
            "current_soh_percentage": round(float(current_soh), 2),
        },
        "predicted_next_soh_percentage": forecast_series[1]["predicted_soh_percentage"],
        "uncertainty_rmse_percentage": round(deg_rmse, 2),
        "forecast_series": forecast_series,
        "experimental_rul": {
            "eol_threshold_soh_percentage": EOL_THRESHOLD_SOH,
            "estimated_remaining_cycles": est_cycles,
            "uncertainty_range_cycles": {
                "min_cycles": max(0, est_cycles - pad),
                "max_cycles": est_cycles + pad,
            },
            "method": rul_mid["method"],
            "disclaimer": (
                "Experimental research estimate anchored on laboratory CALCE CS2 degradation dynamics. "
                "This is NOT a guaranteed battery replacement date or OEM warranty metric."
            ),
        },
        "model_info": {
            "degradation_model": metadata["degradation_forecast_model"]["selected_model"],
            "soh_model": metadata["soh_prediction_model"]["selected_model"],
            "trained_at": metadata["trained_at"],
            "training_dataset": metadata["dataset"]["name"],
        },
        "limitations": metadata["limitations"],
        "predicted_at": datetime.now(timezone.utc).isoformat(),
    }
