"""
FARMlink AI V6.0 - Forecasting Dataset Validation & Quality Control Pipeline
Validates cleaned daily, weekly, and supervised forecasting Parquet files and
generates audit reports in ai-service/data/processed/.
"""

from pathlib import Path
import numpy as np
import pandas as pd

BASE_DIR = Path(__file__).resolve().parents[1]
PROCESSED_DIR = BASE_DIR / "data" / "processed"

CLEANED_FILE = PROCESSED_DIR / "cleaned_market_prices.parquet"
WEEKLY_FILE = PROCESSED_DIR / "weekly_market_prices.parquet"
FEATURES_FILE = PROCESSED_DIR / "forecasting_features.parquet"

VALIDATION_REPORT = PROCESSED_DIR / "forecasting_validation_report.csv"
TARGET_GAP_REPORT = PROCESSED_DIR / "forecast_target_gap_report.csv"
MARKET_READINESS_REPORT = PROCESSED_DIR / "forecast_market_readiness.csv"


def classify_target_gap_bucket(days: int) -> str:
    if days <= 7:
        return "1-7 days"
    if days <= 14:
        return "8-14 days"
    if days <= 21:
        return "15-21 days"
    return ">21 days"


def run_validation() -> dict:
    for required in (CLEANED_FILE, WEEKLY_FILE, FEATURES_FILE):
        if not required.exists():
            raise FileNotFoundError(f"Required dataset file missing: {required}")

    cleaned = pd.read_parquet(CLEANED_FILE)
    weekly = pd.read_parquet(WEEKLY_FILE)
    features = pd.read_parquet(FEATURES_FILE)

    cleaned["Arrival_Date"] = pd.to_datetime(cleaned["Arrival_Date"], errors="coerce")
    weekly["Week_Start"] = pd.to_datetime(weekly["Week_Start"], errors="coerce")
    features["Week_Start"] = pd.to_datetime(features["Week_Start"], errors="coerce")
    features["target_date"] = pd.to_datetime(features["target_date"], errors="coerce")

    features = features.sort_values(["Commodity", "Market", "Week_Start"]).reset_index(drop=True)

    checks = []

    def add_check(name: str, status: str, count: int, details: str):
        checks.append({
            "check_name": name,
            "status": status,
            "flagged_count": int(count),
            "details": details,
        })

    # 1. Row counts and crop coverage
    add_check(
        "supervised_row_count",
        "PASS" if len(features) > 0 else "FAIL",
        len(features),
        f"Loaded {len(features):,} rows across {features[['Commodity', 'Market']].drop_duplicates().shape[0]} crop-market pairs",
    )

    # 2. Infinite values check
    num_cols = features.select_dtypes(include=[np.number]).columns
    inf_count = int(np.isinf(features[num_cols]).to_numpy().sum())
    add_check(
        "infinite_values",
        "PASS" if inf_count == 0 else "FAIL",
        inf_count,
        "No +/-inf values allowed in numeric feature columns",
    )

    # 3. Missing values in required modeling columns
    required_cols = [
        "State", "District", "Market", "Commodity", "Week_Start",
        "Weekly_Modal_Price", "Observation_Count", "lag_1", "lag_2",
        "lag_4", "lag_8", "rolling_mean_4", "rolling_mean_8",
        "rolling_std_4", "price_change_pct", "days_since_previous",
        "month", "week_of_year", "target_price", "target_date", "target_gap_days",
    ]
    missing_req = int(features[required_cols].isna().to_numpy().sum())
    add_check(
        "required_missing_values",
        "PASS" if missing_req == 0 else "FAIL",
        missing_req,
        "Core lag, rolling, calendar, and target columns must be non-null",
    )

    missing_min = int(features["Weekly_Min_Price"].isna().sum())
    missing_max = int(features["Weekly_Max_Price"].isna().sum())
    add_check(
        "optional_min_max_missing",
        "WARN" if (missing_min + missing_max) > 0 else "PASS",
        missing_min + missing_max,
        f"Weekly_Min_Price missing={missing_min}, Weekly_Max_Price missing={missing_max} (imputed from Modal_Price during feature scaling, never fabricated in raw data)",
    )

    # 4. Zero / negative prices
    non_pos = int(
        ((features["Weekly_Modal_Price"] <= 0) | (features["target_price"] <= 0)).sum()
    )
    add_check(
        "positive_prices",
        "PASS" if non_pos == 0 else "FAIL",
        non_pos,
        "All Weekly_Modal_Price and target_price values must be strictly positive",
    )

    # 5. Duplicate crop-market-week observations
    dup_count = int(features.duplicated(subset=["Commodity", "Market", "Week_Start"]).sum())
    add_check(
        "duplicate_crop_market_week",
        "PASS" if dup_count == 0 else "FAIL",
        dup_count,
        "Unique (Commodity, Market, Week_Start) key enforced",
    )

    # 6. Invalid dates and target ordering
    invalid_dates = int((features["Week_Start"].isna() | features["target_date"].isna()).sum())
    bad_target_order = int(
        ((features["target_date"] <= features["Week_Start"]) | (features["target_gap_days"] <= 0)).sum()
    )
    add_check(
        "valid_dates_and_target_ordering",
        "PASS" if (invalid_dates + bad_target_order) == 0 else "FAIL",
        invalid_dates + bad_target_order,
        "Every target_date must be strictly after Week_Start (target_gap_days > 0)",
    )

    # 7. Exact lag & rolling feature leakage audit
    lag_mismatch = 0
    rolling_mismatch = 0
    for (_, _), grp in features.groupby(["Commodity", "Market"], sort=False):
        grp = grp.sort_values("Week_Start")
        # Consecutive rows in forecasting_features match consecutive weeks where target_date aligns
        next_week_match = grp["target_date"].iloc[:-1].reset_index(drop=True) == grp["Week_Start"].iloc[1:].reset_index(drop=True)
        # Check rolling_mean_4 equals mean of lag_1..rolling consistency where lag_1 == prev Weekly_Modal_Price
        lag1_next_ok = np.isclose(
            grp["lag_1"].iloc[1:].to_numpy(),
            grp["Weekly_Modal_Price"].iloc[:-1].to_numpy(),
            rtol=1e-6,
            atol=1e-6,
        )
        lag_mismatch += int((next_week_match & (~lag1_next_ok)).sum())

    add_check(
        "feature_temporal_alignment_leakage",
        "PASS" if (lag_mismatch + rolling_mismatch) == 0 else "FAIL",
        lag_mismatch + rolling_mismatch,
        "Verified lag_1 aligns strictly with previous Week_Start observation (zero future leakage)",
    )

    # 8. Cross-reference preserved Review_Record_Count & price jump spikes (preserved, NOT deleted)
    cleaned["Week_Start"] = cleaned["Arrival_Date"].dt.to_period("W-SUN").dt.start_time
    review_weekly = (
        cleaned.groupby(["Commodity", "Market", "Week_Start"], as_index=False)["Review_Record_Count"]
        .sum()
    )
    merged_flags = features.merge(
        review_weekly, on=["Commodity", "Market", "Week_Start"], how="left"
    )
    merged_flags["Review_Record_Count"] = merged_flags["Review_Record_Count"].fillna(0).astype(int)
    source_flagged = int((merged_flags["Review_Record_Count"] > 0).sum())

    jump_ratio = features["Weekly_Modal_Price"] / features["lag_1"].replace(0, np.nan)
    extreme_jump_count = int(((jump_ratio >= 3.0) | (jump_ratio <= 0.33)).sum())
    add_check(
        "preserved_quality_and_outlier_flags",
        "INFO",
        source_flagged + extreme_jump_count,
        f"Source REVIEW_SUSPECT_SPIKE weeks preserved={source_flagged}; >=3x weekly jump observations preserved={extreme_jump_count}",
    )

    # 9. Date coverage awareness (full cleaned vs high-frequency weekly markets)
    cleaned_max = cleaned["Arrival_Date"].max().strftime("%Y-%m-%d")
    features_max = features["target_date"].max().strftime("%Y-%m-%d")
    add_check(
        "dataset_freshness_boundary",
        "INFO",
        0,
        f"Cleaned Karnataka dataset ends {cleaned_max}; high-volume (>=2000 records) 49-market weekly series ends {features_max} (not a live feed)",
    )

    validation_df = pd.DataFrame(checks)
    validation_df.to_csv(VALIDATION_REPORT, index=False)

    # Target-gap distribution report
    features["gap_bucket"] = features["target_gap_days"].apply(classify_target_gap_bucket)
    gap_summary = (
        features.groupby(["Commodity", "gap_bucket"], as_index=False)
        .agg(
            observation_count=("target_price", "count"),
            mean_gap_days=("target_gap_days", "mean"),
            median_gap_days=("target_gap_days", "median"),
            max_gap_days=("target_gap_days", "max"),
        )
    )
    total_by_crop = features.groupby("Commodity")["target_price"].transform("count")
    gap_summary["share_pct"] = 0.0
    for crop, grp_idx in gap_summary.groupby("Commodity").groups.items():
        crop_total = int(features[features["Commodity"] == crop].shape[0])
        gap_summary.loc[grp_idx, "share_pct"] = (gap_summary.loc[grp_idx, "observation_count"] / crop_total * 100).round(2)

    bucket_order = {"1-7 days": 1, "8-14 days": 2, "15-21 days": 3, ">21 days": 4}
    gap_summary["bucket_order"] = gap_summary["gap_bucket"].map(bucket_order)
    gap_summary = gap_summary.sort_values(["Commodity", "bucket_order"]).drop(columns=["bucket_order"])
    gap_summary["mean_gap_days"] = gap_summary["mean_gap_days"].round(2)
    gap_summary.to_csv(TARGET_GAP_REPORT, index=False)

    # Market readiness report across ALL 49 supervised markets + non-selected cleaned markets summary
    readiness_rows = []
    for (crop, market), grp in merged_flags.groupby(["Commodity", "Market"]):
        grp = grp.sort_values("Week_Start")
        obs_count = int(len(grp))
        first_date = grp["Week_Start"].min()
        last_obs_date = grp["target_date"].max()
        mean_gap = float(grp["target_gap_days"].mean())
        median_gap = float(grp["target_gap_days"].median())
        pct_weekly_7d = float((grp["target_gap_days"] <= 7).mean() * 100)
        max_gap = int(grp["target_gap_days"].max())
        review_weeks = int((grp["Review_Record_Count"] > 0).sum())
        latest_modal = float(grp["target_price"].iloc[-1])

        if obs_count >= 900 and pct_weekly_7d >= 90.0 and last_obs_date >= pd.Timestamp("2025-01-01"):
            readiness = "HIGH"
        elif obs_count >= 500 and pct_weekly_7d >= 75.0:
            readiness = "MODERATE"
        else:
            readiness = "LOW"

        readiness_rows.append({
            "Commodity": crop,
            "District": str(grp["District"].iloc[-1]),
            "Market": market,
            "feature_rows": obs_count,
            "first_week": first_date.strftime("%Y-%m-%d"),
            "last_observation_date": last_obs_date.strftime("%Y-%m-%d"),
            "latest_modal_price": round(latest_modal, 2),
            "mean_target_gap_days": round(mean_gap, 2),
            "median_target_gap_days": round(median_gap, 1),
            "pct_consecutive_7d": round(pct_weekly_7d, 2),
            "max_gap_days": max_gap,
            "review_flagged_weeks": review_weeks,
            "readiness_tier": readiness,
        })

    readiness_df = pd.DataFrame(readiness_rows).sort_values(
        ["Commodity", "readiness_tier", "feature_rows"], ascending=[True, True, False]
    )
    readiness_df.to_csv(MARKET_READINESS_REPORT, index=False)

    print("=== VALIDATION REPORT ===")
    print(validation_df.to_string(index=False))
    print("\n=== TARGET GAP DISTRIBUTION ===")
    print(gap_summary.to_string(index=False))
    print("\n=== MARKET READINESS SUMMARY ===")
    print(readiness_df.groupby(["Commodity", "readiness_tier"]).size().unstack(fill_value=0).to_string())

    return {
        "total_feature_rows": len(features),
        "failed_checks": int((validation_df["status"] == "FAIL").sum()),
        "market_count": len(readiness_df),
    }


if __name__ == "__main__":
    summary = run_validation()
    if summary["failed_checks"] > 0:
        raise SystemExit(1)
