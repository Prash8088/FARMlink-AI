
from pathlib import Path

import numpy as np
import pandas as pd


# ---------------------------------------------------------
# Configuration
# ---------------------------------------------------------

BASE_DIR = Path(__file__).resolve().parents[1]

INPUT_FILE = (
    BASE_DIR / "data" / "processed" / "weekly_market_prices.parquet"
)

OUTPUT_DIR = BASE_DIR / "data" / "processed"

OUTPUT_FILE = (
    OUTPUT_DIR / "forecasting_features.parquet"
)

SUMMARY_FILE = (
    OUTPUT_DIR / "forecasting_features_summary.csv"
)

TARGET_COLUMN = "Weekly_Modal_Price"

GROUP_COLUMNS = ["Commodity", "Market"]

LAG_PERIODS = [1, 2, 4, 8]

MIN_HISTORY = 8


# ---------------------------------------------------------
# Load dataset
# ---------------------------------------------------------

def load_data():
    print("\nLoading weekly market dataset...")

    if not INPUT_FILE.exists():
        raise FileNotFoundError(INPUT_FILE)

    df = pd.read_parquet(INPUT_FILE)

    df["Week_Start"] = pd.to_datetime(
        df["Week_Start"],
        errors="coerce"
    )

    df[TARGET_COLUMN] = pd.to_numeric(
        df[TARGET_COLUMN],
        errors="coerce"
    )

    df = df.dropna(
        subset=[
            "Commodity",
            "Market",
            "Week_Start",
            TARGET_COLUMN
        ]
    )

    df = df[df[TARGET_COLUMN] > 0].copy()

    df = df.sort_values(
        GROUP_COLUMNS + ["Week_Start"]
    ).reset_index(drop=True)

    duplicate_count = df.duplicated(
        subset=GROUP_COLUMNS + ["Week_Start"]
    ).sum()

    if duplicate_count:
        raise ValueError(
            f"Found {duplicate_count} duplicate crop-market-week rows."
        )

    print(f"Loaded observations: {len(df):,}")

    return df


# ---------------------------------------------------------
# Generate features for one market
# ---------------------------------------------------------

def create_market_features(group):
    group = group.sort_values("Week_Start").copy()

    prices = group[TARGET_COLUMN]

    # Features use only information available before the target row.
    for lag in LAG_PERIODS:
        group[f"lag_{lag}"] = prices.shift(lag)

    previous_prices = prices.shift(1)

    group["rolling_mean_4"] = (
        previous_prices
        .rolling(window=4, min_periods=4)
        .mean()
    )

    group["rolling_mean_8"] = (
        previous_prices
        .rolling(window=8, min_periods=8)
        .mean()
    )

    group["rolling_std_4"] = (
        previous_prices
        .rolling(window=4, min_periods=4)
        .std()
    )

    group["price_change_pct"] = (
        (previous_prices - prices.shift(2))
        / prices.shift(2).replace(0, np.nan)
    ) * 100

    # Actual calendar gap between market observations.
    group["days_since_previous"] = (
        group["Week_Start"].diff().dt.days
    )

    # Calendar information for the target observation.
    group["month"] = group["Week_Start"].dt.month

    group["week_of_year"] = (
        group["Week_Start"].dt.isocalendar().week.astype(int)
    )

    # Target is the next observed weekly market price.
    group["target_price"] = prices.shift(-1)

    group["target_date"] = group["Week_Start"].shift(-1)

    group["target_gap_days"] = (
        group["target_date"] - group["Week_Start"]
    ).dt.days

    return group


# ---------------------------------------------------------
# Build feature dataset
# ---------------------------------------------------------

def build_features(df):
    print("\nGenerating forecasting features...")

    feature_groups = []

    grouped = df.groupby(
        GROUP_COLUMNS,
        sort=False,
        group_keys=False
    )

    total_groups = grouped.ngroups

    for index, (_, group) in enumerate(grouped, start=1):
        featured = create_market_features(group)

        feature_groups.append(featured)

        if index % 10 == 0 or index == total_groups:
            print(
                f"Processed {index}/{total_groups} "
                "crop-market combinations"
            )

    result = pd.concat(
        feature_groups,
        ignore_index=True
    )

    # Remove rows without enough past information or a future target.
    required_columns = [
        "lag_1",
        "lag_2",
        "lag_4",
        "lag_8",
        "rolling_mean_4",
        "rolling_mean_8",
        "rolling_std_4",
        "price_change_pct",
        "days_since_previous",
        "target_price",
        "target_date",
        "target_gap_days"
    ]

    before = len(result)

    result = result.dropna(
        subset=required_columns
    ).copy()

    result = result[
        result["target_gap_days"] > 0
    ].copy()

    # Preserve reasonable feature types.
    result["target_gap_days"] = (
        result["target_gap_days"].astype(int)
    )

    result["days_since_previous"] = (
        result["days_since_previous"].astype(int)
    )

    print(f"\nRows before feature filtering: {before:,}")
    print(f"Rows after feature filtering: {len(result):,}")
    print(f"Rows removed: {before - len(result):,}")

    return result


# ---------------------------------------------------------
# Dataset summary
# ---------------------------------------------------------

def generate_summary(features):
    summary = (
        features.groupby(["Commodity", "Market"])
        .agg(
            feature_rows=("target_price", "count"),
            first_target_date=("target_date", "min"),
            last_target_date=("target_date", "max"),
            average_target_price=("target_price", "mean"),
            median_target_price=("target_price", "median"),
            average_target_gap_days=("target_gap_days", "mean"),
            maximum_target_gap_days=("target_gap_days", "max")
        )
        .reset_index()
    )

    return summary.sort_values(
        ["Commodity", "feature_rows"],
        ascending=[True, False]
    )


# ---------------------------------------------------------
# Main
# ---------------------------------------------------------

def main():
    OUTPUT_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    df = load_data()

    features = build_features(df)

    if features.empty:
        raise ValueError(
            "No feature rows generated. Check market history."
        )

    summary = generate_summary(features)

    features.to_parquet(
        OUTPUT_FILE,
        index=False
    )

    summary.to_csv(
        SUMMARY_FILE,
        index=False
    )

    print("\n========================================")
    print("FORECASTING FEATURE GENERATION COMPLETED")
    print("========================================")

    print(f"\nFeature dataset: {OUTPUT_FILE}")
    print(f"Summary report: {SUMMARY_FILE}")

    print(f"\nTotal feature rows: {len(features):,}")

    print("\nRows by crop:")
    print(
        features.groupby("Commodity")
        .size()
        .to_string()
    )

    print("\nAverage target price by crop:")
    print(
        features.groupby("Commodity")["target_price"]
        .mean()
        .round(2)
        .to_string()
    )

    print("\nAverage target gap by crop:")
    print(
        features.groupby("Commodity")["target_gap_days"]
        .mean()
        .round(2)
        .to_string()
    )

    print("\nGenerated columns:")
    print(features.columns.tolist())


if __name__ == "__main__":
    main()
