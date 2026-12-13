"""Dataset inspection and cycle-level preprocessing for CALCE CS2 cells."""

from datetime import datetime
import glob
import json
import os
import re
from typing import Any

import numpy as np
import pandas as pd

DEFAULT_RAW_BASE = "/Users/kaviprakashmayilsamy/Desktop/OLD /DATASETS"
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PROCESSED_CSV_PATH = os.path.join(
    PROJECT_ROOT, "dataset", "processed", "cs2_cycle_features.csv"
)
INSPECTION_REPORT_PATH = os.path.join(
    PROJECT_ROOT, "reports", "dataset_inspection_report.json"
)

# CALCE CS2 cells have a documented nominal rated capacity of 1.1 Ah.
CALCE_CS2_NOMINAL_CAPACITY_AH = 1.1
CELL_IDS = ["CS2_35", "CS2_36", "CS2_37", "CS2_38"]

FILENAME_DATE_RE = re.compile(r"_(\d{1,2})_(\d{1,2})_(\d{2})\.xlsx$", re.IGNORECASE)


def parse_file_date(filepath: str) -> datetime:
    name = os.path.basename(filepath)
    match = FILENAME_DATE_RE.search(name)
    if not match:
        return datetime.max
    month, day, year_2d = map(int, match.groups())
    return datetime(2000 + year_2d, month, day)


def _find_channel_sheet(excel_path: str) -> str | None:
    xl = pd.ExcelFile(excel_path, engine="openpyxl")
    for sheet in xl.sheet_names:
        if sheet.lower().startswith("channel"):
            return sheet
    return None


def extract_cycle_features(
    raw_base: str = DEFAULT_RAW_BASE,
    reference_capacity_ah: float = CALCE_CS2_NOMINAL_CAPACITY_AH,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Inspect and preprocess raw CALCE CS2 Excel files into clean cycle features."""
    if reference_capacity_ah <= 0:
        raise ValueError("reference_capacity_ah must be positive.")

    all_rows: list[dict[str, Any]] = []
    inspection: dict[str, Any] = {
        "dataset_name": "CALCE CS2 LiCoO2 Battery Cycling Dataset",
        "source_directory": raw_base,
        "reference_capacity_ah": reference_capacity_ah,
        "reference_capacity_basis": "Documented CALCE CS2 nominal rated cell capacity (1.1 Ah)",
        "cells": {},
        "limitations": [
            "Laboratory single-cell data (1.1 Ah LiCoO2 prismatic cells), not full EV battery packs.",
            "Ambient/cell temperature is not recorded in the Arbin Channel_* sheets.",
            "Accelerated constant-current/constant-voltage cycling does not capture real-world drive cycles or regenerative braking.",
            "Missing or truncated end-of-file discharge cycles (min discharge voltage > 2.85 V or capacity <= 0.25 Ah) are excluded during cleaning.",
        ],
    }

    for cell_id in CELL_IDS:
        cell_dir = os.path.join(raw_base, cell_id)
        files = sorted(
            glob.glob(os.path.join(cell_dir, "*.xlsx")),
            key=parse_file_date,
        )
        raw_row_count = 0
        raw_null_count = 0
        raw_cycle_count = 0
        kept_cycle_count = 0
        dropped_partial_cycles = 0
        columns_seen: list[str] = []
        dtypes_seen: dict[str, str] = {}
        global_cycle = 0

        for file_path in files:
            sheet_name = _find_channel_sheet(file_path)
            if not sheet_name:
                continue
            df = pd.read_excel(file_path, sheet_name=sheet_name, engine="openpyxl")
            if df.empty:
                continue

            if not columns_seen:
                columns_seen = [str(c) for c in df.columns]
                dtypes_seen = {str(c): str(dt) for c, dt in df.dtypes.items()}

            raw_row_count += int(len(df))
            raw_null_count += int(df.isna().sum().sum())

            # Clean non-finite / missing critical columns
            df = df.dropna(
                subset=["Cycle_Index", "Current(A)", "Voltage(V)", "Discharge_Capacity(Ah)"]
            )

            for _, cycle_df in df.groupby("Cycle_Index", sort=True):
                raw_cycle_count += 1
                dis = cycle_df[cycle_df["Current(A)"] < -0.05]
                chg = cycle_df[cycle_df["Current(A)"] > 0.05]

                if dis.empty or len(dis) < 5:
                    dropped_partial_cycles += 1
                    continue

                dcap_ah = float(
                    dis["Discharge_Capacity(Ah)"].max()
                    - dis["Discharge_Capacity(Ah)"].min()
                )
                v_min = float(dis["Voltage(V)"].min())
                v_max = float(dis["Voltage(V)"].max())

                # Exclude partial/interrupted discharges or invalid spikes
                if (
                    not np.isfinite(dcap_ah)
                    or dcap_ah <= 0.25
                    or dcap_ah > 1.4
                    or v_min > 2.85
                ):
                    dropped_partial_cycles += 1
                    continue

                global_cycle += 1
                kept_cycle_count += 1

                soh_pct = round((dcap_ah / reference_capacity_ah) * 100.0, 4)

                # Non-leaky electrical & charging profile features
                v_mean = float(dis["Voltage(V)"].mean())
                v_std = float(dis["Voltage(V)"].std(ddof=0))
                v_drop = float(dis["Voltage(V)"].iloc[0] - dis["Voltage(V)"].iloc[-1])

                dv_dt_series = dis["dV/dt(V/s)"].replace([np.inf, -np.inf], np.nan).dropna()
                dv_dt_mean = float(dv_dt_series.mean()) if not dv_dt_series.empty else 0.0

                ir_series = (
                    cycle_df["Internal_Resistance(Ohm)"]
                    .replace([np.inf, -np.inf], np.nan)
                )
                ir_valid = ir_series[ir_series > 0].dropna()
                ir_median = float(ir_valid.median()) if not ir_valid.empty else np.nan

                chg_v_mean = float(chg["Voltage(V)"].mean()) if not chg.empty else np.nan
                chg_v_max = float(chg["Voltage(V)"].max()) if not chg.empty else np.nan
                chg_i_mean = float(chg["Current(A)"].mean()) if not chg.empty else np.nan
                dis_i_mean = float(abs(dis["Current(A)"].mean()))

                # Constant-voltage fraction of charging step (high CV fraction correlates with aging)
                if not chg.empty and len(chg) >= 5:
                    cv_points = (chg["Voltage(V)"] >= 4.18).sum()
                    cv_fraction = float(cv_points / len(chg))
                else:
                    cv_fraction = np.nan

                all_rows.append(
                    {
                        "cell_id": cell_id,
                        "source_file": os.path.basename(file_path),
                        "cycle_number": global_cycle,
                        "discharge_mean_voltage_v": round(v_mean, 5),
                        "discharge_min_voltage_v": round(v_min, 5),
                        "discharge_max_voltage_v": round(v_max, 5),
                        "discharge_std_voltage_v": round(v_std, 5),
                        "discharge_voltage_drop_v": round(v_drop, 5),
                        "discharge_dv_dt_mean": round(dv_dt_mean, 7),
                        "discharge_current_mean_a": round(dis_i_mean, 5),
                        "charge_mean_voltage_v": round(chg_v_mean, 5)
                        if pd.notna(chg_v_mean)
                        else np.nan,
                        "charge_max_voltage_v": round(chg_v_max, 5)
                        if pd.notna(chg_v_max)
                        else np.nan,
                        "charge_mean_current_a": round(chg_i_mean, 5)
                        if pd.notna(chg_i_mean)
                        else np.nan,
                        "charge_cv_fraction": round(cv_fraction, 5)
                        if pd.notna(cv_fraction)
                        else np.nan,
                        "internal_resistance_ohm": round(ir_median, 5)
                        if pd.notna(ir_median)
                        else np.nan,
                        "discharge_capacity_ah": round(dcap_ah, 5),
                        "soh_percentage": soh_pct,
                    }
                )

        inspection["cells"][cell_id] = {
            "files_count": len(files),
            "raw_rows": raw_row_count,
            "raw_null_cells": raw_null_count,
            "raw_cycles_seen": raw_cycle_count,
            "valid_cycles_kept": kept_cycle_count,
            "dropped_partial_or_invalid_cycles": dropped_partial_cycles,
            "columns": columns_seen,
            "dtypes": dtypes_seen,
        }

    result_df = pd.DataFrame(all_rows)
    if not result_df.empty:
        # Impute rare missing internal_resistance or charge stats only AFTER split in sklearn,
        # but record raw missing counts per engineered column in the inspection report.
        inspection["engineered_null_counts"] = {
            col: int(result_df[col].isna().sum()) for col in result_df.columns
        }
        inspection["total_valid_cycles"] = int(len(result_df))
        inspection["soh_summary"] = {
            "min": round(float(result_df["soh_percentage"].min()), 2),
            "max": round(float(result_df["soh_percentage"].max()), 2),
            "mean": round(float(result_df["soh_percentage"].mean()), 2),
        }

    os.makedirs(os.path.dirname(PROCESSED_CSV_PATH), exist_ok=True)
    result_df.to_csv(PROCESSED_CSV_PATH, index=False)

    os.makedirs(os.path.dirname(INSPECTION_REPORT_PATH), exist_ok=True)
    with open(INSPECTION_REPORT_PATH, "w", encoding="utf-8") as f:
        json.dump(inspection, f, indent=2)

    return result_df, inspection


if __name__ == "__main__":
    df_cycles, report = extract_cycle_features()
    print(f"Saved {len(df_cycles)} clean cycles to {PROCESSED_CSV_PATH}")
    print("SOH summary:", report.get("soh_summary"))
    for cid, stats in report["cells"].items():
        print(
            f"  {cid}: files={stats['files_count']}, kept={stats['valid_cycles_kept']}, dropped={stats['dropped_partial_or_invalid_cycles']}"
        )
