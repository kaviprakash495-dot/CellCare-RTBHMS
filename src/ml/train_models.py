"""Train and evaluate cell-aware SOH, degradation trend, and RUL models on CALCE CS2."""

from datetime import datetime, timezone
import json
import os
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.base import clone
from sklearn.ensemble import (
    ExtraTreesRegressor,
    GradientBoostingRegressor,
    HistGradientBoostingRegressor,
    RandomForestRegressor,
)
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.model_selection import GroupKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from src.ml.predictor import estimate_rul_from_forecast

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PROCESSED_CSV_PATH = os.path.join(
    PROJECT_ROOT, "dataset", "processed", "cs2_cycle_features.csv"
)
MODELS_DIR = os.path.join(PROJECT_ROOT, "models")
SOH_MODEL_PATH = os.path.join(MODELS_DIR, "soh_model.joblib")
DEGRADATION_MODEL_PATH = os.path.join(MODELS_DIR, "degradation_forecaster.joblib")
METADATA_PATH = os.path.join(MODELS_DIR, "model_metadata.json")

LAB_SOH_FEATURES = [
    "discharge_mean_voltage_v",
    "discharge_min_voltage_v",
    "discharge_max_voltage_v",
    "discharge_std_voltage_v",
    "discharge_voltage_drop_v",
    "discharge_dv_dt_mean",
    "charge_mean_voltage_v",
    "charge_cv_fraction",
    "internal_resistance_ohm",
]

DEGRADATION_FEATURES = ["current_cycle", "current_soh", "horizon_cycles"]
FORECAST_HORIZONS = [10, 25, 50, 100, 150, 200, 250, 300]
EOL_THRESHOLD_SOH = 80.0


def _evaluate_predictions(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    return {
        "mae": round(float(mean_absolute_error(y_true, y_pred)), 4),
        "rmse": round(float(root_mean_squared_error(y_true, y_pred)), 4),
        "r2": round(float(r2_score(y_true, y_pred)), 4),
    }


def _evaluate_group_cv(
    estimator: Pipeline, X: pd.DataFrame, y: pd.Series, groups: pd.Series
) -> dict[str, Any]:
    gkf = GroupKFold(n_splits=groups.nunique())
    fold_metrics = []
    oof_true = []
    oof_pred = []

    for train_idx, test_idx in gkf.split(X, y, groups):
        model = clone(estimator)
        model.fit(X.iloc[train_idx], y.iloc[train_idx])
        preds = model.predict(X.iloc[test_idx])
        y_fold = y.iloc[test_idx].to_numpy()

        fold_metrics.append(
            {
                "held_out_cell": str(groups.iloc[test_idx].iloc[0]),
                **_evaluate_predictions(y_fold, preds),
            }
        )
        oof_true.append(y_fold)
        oof_pred.append(preds)

    all_true = np.concatenate(oof_true)
    all_pred = np.concatenate(oof_pred)
    overall = _evaluate_predictions(all_true, all_pred)
    return {"overall": overall, "folds": fold_metrics}


def _build_horizon_pairs(df: pd.DataFrame) -> pd.DataFrame:
    pairs = []
    for cell_id, group_df in df.groupby("cell_id"):
        ordered = group_df.sort_values("cycle_number").reset_index(drop=True)
        cycles = ordered["cycle_number"].to_numpy()
        soh = ordered["soh_percentage"].to_numpy()

        for i in range(0, len(ordered), 4):
            for horizon in FORECAST_HORIZONS:
                target_cycle = cycles[i] + horizon
                j = int(np.searchsorted(cycles, target_cycle))
                if j < len(ordered) and abs(int(cycles[j]) - int(target_cycle)) <= 3:
                    pairs.append(
                        {
                            "cell_id": cell_id,
                            "current_cycle": float(cycles[i]),
                            "current_soh": float(soh[i]),
                            "horizon_cycles": float(cycles[j] - cycles[i]),
                            "future_soh": float(soh[j]),
                        }
                    )
    return pd.DataFrame(pairs)


def _evaluate_rul_on_cells(
    df: pd.DataFrame, deg_estimator: Pipeline, eol_threshold: float = EOL_THRESHOLD_SOH
) -> dict[str, Any]:
    """Leave-one-cell-out RUL validation (cycles until SOH crosses 80%)."""
    pairs_df = _build_horizon_pairs(df)
    gkf = GroupKFold(n_splits=df["cell_id"].nunique())

    true_ruls = []
    pred_ruls = []
    horizons_grid = np.array(FORECAST_HORIZONS, dtype=float)

    for train_idx, test_idx in gkf.split(df, df["soh_percentage"], df["cell_id"]):
        train_cells = set(df.iloc[train_idx]["cell_id"].unique())
        test_df = df.iloc[test_idx].sort_values("cycle_number")

        train_pairs = pairs_df[pairs_df["cell_id"].isin(train_cells)]
        model = clone(deg_estimator)
        model.fit(train_pairs[DEGRADATION_FEATURES], train_pairs["future_soh"])

        # Find first cycle where test cell permanently drops below EOL threshold
        below = test_df[test_df["soh_percentage"] < eol_threshold]
        if below.empty:
            continue
        eol_cycle = float(below.iloc[0]["cycle_number"])

        above = test_df[test_df["soh_percentage"] >= eol_threshold]
        for _, row in above.iloc[::15].iterrows():
            c0 = float(row["cycle_number"])
            s0 = float(row["soh_percentage"])
            query = pd.DataFrame(
                {
                    "current_cycle": np.full_like(horizons_grid, c0),
                    "current_soh": np.full_like(horizons_grid, s0),
                    "horizon_cycles": horizons_grid,
                }
            )
            forecast = model.predict(query)
            rul_res = estimate_rul_from_forecast(s0, horizons_grid, forecast, eol_threshold)
            true_ruls.append(max(0.0, eol_cycle - c0))
            pred_ruls.append(float(rul_res["estimated_remaining_cycles"]))

    if not true_ruls:
        return {"samples": 0, "mae_cycles": None, "rmse_cycles": None}

    yt = np.array(true_ruls)
    yp = np.array(pred_ruls)
    return {
        "samples": int(len(yt)),
        "mae_cycles": round(float(mean_absolute_error(yt, yp)), 2),
        "rmse_cycles": round(float(root_mean_squared_error(yt, yp)), 2),
    }


def train_and_save_models(csv_path: str = PROCESSED_CSV_PATH) -> dict[str, Any]:
    if not os.path.exists(csv_path):
        raise FileNotFoundError(
            f"Processed dataset not found at {csv_path}. Run src.ml.preprocess_cs2 first."
        )

    df = pd.read_csv(csv_path)
    X_lab = df[LAB_SOH_FEATURES]
    y = df["soh_percentage"]
    groups = df["cell_id"]

    # 1. Compare SOH estimation models (zero cell leakage, zero target leakage)
    soh_candidates: dict[str, Pipeline] = {
        "Ridge Regression (Baseline)": Pipeline(
            [
                ("imputer", SimpleImputer(strategy="median")),
                ("scaler", StandardScaler()),
                ("regressor", Ridge(alpha=1.0)),
            ]
        ),
        "Random Forest": Pipeline(
            [
                ("imputer", SimpleImputer(strategy="median")),
                (
                    "regressor",
                    RandomForestRegressor(
                        n_estimators=200, min_samples_leaf=3, random_state=42, n_jobs=-1
                    ),
                ),
            ]
        ),
        "Extra Trees": Pipeline(
            [
                ("imputer", SimpleImputer(strategy="median")),
                (
                    "regressor",
                    ExtraTreesRegressor(
                        n_estimators=200, min_samples_leaf=3, random_state=42, n_jobs=-1
                    ),
                ),
            ]
        ),
        "Gradient Boosting": Pipeline(
            [
                ("imputer", SimpleImputer(strategy="median")),
                (
                    "regressor",
                    GradientBoostingRegressor(
                        n_estimators=200, max_depth=4, learning_rate=0.05, random_state=42
                    ),
                ),
            ]
        ),
        "HistGradientBoosting": Pipeline(
            [
                ("imputer", SimpleImputer(strategy="median")),
                (
                    "regressor",
                    HistGradientBoostingRegressor(
                        max_iter=200, max_depth=6, learning_rate=0.05, random_state=42
                    ),
                ),
            ]
        ),
    }

    soh_comparison: list[dict[str, Any]] = []
    best_name = ""
    best_rmse = float("inf")
    best_pipeline: Pipeline | None = None

    for name, pipe in soh_candidates.items():
        cv_result = _evaluate_group_cv(pipe, X_lab, y, groups)
        entry = {
            "model_name": name,
            "validation_method": "Leave-One-Cell-Out GroupKFold (4 cells)",
            **cv_result["overall"],
            "folds": cv_result["folds"],
        }
        soh_comparison.append(entry)
        if cv_result["overall"]["rmse"] < best_rmse:
            best_rmse = cv_result["overall"]["rmse"]
            best_name = name
            best_pipeline = pipe

    assert best_pipeline is not None
    final_soh_model = clone(best_pipeline)
    final_soh_model.fit(X_lab, y)

    # 2. Anchored Degradation Trend Forecaster (horizon forecasting with GroupKFold)
    pairs_df = _build_horizon_pairs(df)
    X_deg = pairs_df[DEGRADATION_FEATURES]
    y_deg = pairs_df["future_soh"]
    g_deg = pairs_df["cell_id"]

    deg_candidates: dict[str, Pipeline] = {
        "Ridge Regression (Baseline)": Pipeline(
            [
                ("scaler", StandardScaler()),
                ("regressor", Ridge(alpha=1.0)),
            ]
        ),
        "Random Forest": Pipeline(
            [
                (
                    "regressor",
                    RandomForestRegressor(
                        n_estimators=150, min_samples_leaf=4, random_state=42, n_jobs=-1
                    ),
                ),
            ]
        ),
        "HistGradientBoosting": Pipeline(
            [
                (
                    "regressor",
                    HistGradientBoostingRegressor(
                        max_iter=180, max_depth=4, learning_rate=0.06, random_state=42
                    ),
                ),
            ]
        ),
    }

    deg_comparison: list[dict[str, Any]] = []
    best_deg_name = ""
    best_deg_rmse = float("inf")
    best_deg_pipe: Pipeline | None = None

    for name, pipe in deg_candidates.items():
        cv_res = _evaluate_group_cv(pipe, X_deg, y_deg, g_deg)
        deg_comparison.append(
            {
                "model_name": name,
                "validation_method": "Leave-One-Cell-Out GroupKFold (Horizon Pairs)",
                "horizon_pairs": int(len(pairs_df)),
                **cv_res["overall"],
            }
        )
        if cv_res["overall"]["rmse"] < best_deg_rmse:
            best_deg_rmse = cv_res["overall"]["rmse"]
            best_deg_name = name
            best_deg_pipe = pipe

    assert best_deg_pipe is not None
    final_deg_model = clone(best_deg_pipe)
    final_deg_model.fit(X_deg, y_deg)

    rul_eval = _evaluate_rul_on_cells(df, best_deg_pipe, EOL_THRESHOLD_SOH)

    os.makedirs(MODELS_DIR, exist_ok=True)
    joblib.dump(final_soh_model, SOH_MODEL_PATH)
    joblib.dump(final_deg_model, DEGRADATION_MODEL_PATH)

    metadata: dict[str, Any] = {
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset": {
            "name": "CALCE CS2 (CS2_35, CS2_36, CS2_37, CS2_38)",
            "total_valid_cycles": int(len(df)),
            "cells": sorted(df["cell_id"].unique().tolist()),
            "reference_capacity_ah": 1.1,
            "eol_threshold_soh_percentage": EOL_THRESHOLD_SOH,
        },
        "soh_prediction_model": {
            "selected_model": best_name,
            "features": LAB_SOH_FEATURES,
            "excluded_leaky_features": [
                "discharge_capacity_ah",
                "discharge_energy_wh",
                "discharge_duration_s",
                "cycle_number",
            ],
            "cv_metrics": next(
                m for m in soh_comparison if m["model_name"] == best_name
            ),
            "model_comparison": soh_comparison,
        },
        "degradation_forecast_model": {
            "selected_model": best_deg_name,
            "features": DEGRADATION_FEATURES,
            "forecast_horizons_cycles": FORECAST_HORIZONS,
            "cv_metrics": next(
                m for m in deg_comparison if m["model_name"] == best_deg_name
            ),
            "model_comparison": deg_comparison,
            "rul_cv_evaluation": rul_eval,
        },
        "limitations": [
            "Trained exclusively on laboratory CALCE CS2 1.1 Ah LiCoO2 cells cycled under constant-current/constant-voltage conditions.",
            "Laboratory cells operate without variable EV driving loads, regenerative braking pulses, or ambient thermal telemetry.",
            "Vehicle pack forecasts anchor the laboratory degradation model at the vehicle's recorded SOH and cycle count and are strictly experimental.",
            "Experimental RUL estimates represent cycle projections to an 80% SOH threshold with uncertainty bounds, never a guaranteed battery replacement date.",
        ],
    }

    with open(METADATA_PATH, "w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=2)

    return metadata


if __name__ == "__main__":
    meta = train_and_save_models()
    print("=== SOH Estimation (Leave-One-Cell-Out GroupKFold) ===")
    for m in meta["soh_prediction_model"]["model_comparison"]:
        print(
            f"  {m['model_name']}: MAE={m['mae']}%, RMSE={m['rmse']}%, R2={m['r2']}"
        )
    print("Selected SOH Model:", meta["soh_prediction_model"]["selected_model"])
    print("=== Degradation Forecast (Leave-One-Cell-Out GroupKFold) ===")
    for d in meta["degradation_forecast_model"]["model_comparison"]:
        print(
            f"  {d['model_name']}: MAE={d['mae']}%, RMSE={d['rmse']}%, R2={d['r2']}"
        )
    print(
        "Selected Degradation Model:",
        meta["degradation_forecast_model"]["selected_model"],
    )
    print("RUL CV Evaluation:", meta["degradation_forecast_model"]["rul_cv_evaluation"])
