# ML Model Evaluation & Dataset Documentation

## 1. Dataset Inspection (`CALCE CS2`)

- **Source:** 106 Arbin battery cycler `.xlsx` files across 4 prismatic LiCoO2 cells:
  - `CS2_35`: 25 files, 928 valid cycles kept (8 partial/invalid dropped)
  - `CS2_36`: 26 files, 920 valid cycles kept (56 dropped)
  - `CS2_37`: 27 files, 986 valid cycles kept (57 dropped)
  - `CS2_38`: 28 files, 1,073 valid cycles kept (9 dropped)
- **Total Clean Cycles:** `3,907` (`0` missing values after cleaning), saved at `dataset/processed/cs2_cycle_features.csv`.
- **Reference Capacity:** `1.1 Ah` (documented CALCE CS2 nominal cell rating). `SOH (%) = (Discharge Capacity Ah / 1.1) * 100`.
- **SOH Range Observed:** `22.96%` to `104.07%` (mean `77.02%`).

## 2. Anti-Leakage & Validation Protocol

- **Excluded Leaky Features:** `discharge_capacity_ah`, `discharge_energy_wh`, `discharge_duration_s`, and `cycle_number` are excluded from instantaneous SOH estimation (`LAB_SOH_FEATURES` uses only voltage profile statistics, `dV/dt`, `charge_cv_fraction`, and `internal_resistance_ohm`).
- **Validation Method:** **Leave-One-Cell-Out `GroupKFold` (4 folds)** — models are trained on 3 cells and evaluated on the 4th completely unseen cell.

## 3. Observed Evaluation Metrics

### Task A — Single-Cell SOH Estimation (`GroupKFold` across 4 cells)
| Model | MAE (%) | RMSE (%) | R² |
|---|---:|---:|---:|
| Ridge Regression (Baseline) | 2.9786 | 5.5630 | 0.9198 |
| **Random Forest (Selected)** | **1.3219** | **2.1257** | **0.9883** |
| HistGradientBoosting | 1.5850 | 3.1074 | 0.9750 |
| Gradient Boosting | 1.6774 | 3.5599 | 0.9672 |
| Extra Trees | 1.6890 | 3.9834 | 0.9589 |

### Task B — Anchored Degradation Forecast (`current_cycle`, `current_soh`, `horizon_cycles`)
| Model | MAE (%) | RMSE (%) | R² |
|---|---:|---:|---:|
| Ridge Regression (Baseline) | 5.5253 | 7.2150 | 0.8646 |
| Random Forest | 3.0526 | 4.6079 | 0.9448 |
| **HistGradientBoosting (Selected)** | **3.0189** | **4.5417** | **0.9463** |

### Task C — Experimental RUL (80% SOH EOL Threshold)
- Evaluated on `158` held-out cell checkpoints via Leave-One-Cell-Out `GroupKFold`:
  - **MAE:** `267.64` cycles | **RMSE:** `318.25` cycles.

## 4. Documented Limitations

1. Trained solely on 1.1 Ah laboratory LiCoO2 cells under CC/CV cycling without variable EV driving loads or temperature sensors.
2. Vehicle pack forecasts anchor the lab degradation curve at the vehicle's recorded cycle count and SOH; they are strictly **experimental research estimates**, not OEM-calibrated predictions.
3. Experimental RUL intervals are cycle projections to 80% SOH with uncertainty bounds and must never be presented as guaranteed battery replacement dates.
