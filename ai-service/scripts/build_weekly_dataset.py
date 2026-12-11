
from pathlib import Path

import pandas as pd


BASE_DIR = Path(__file__).resolve().parents[1]

INPUT_FILE = BASE_DIR / "data" / "processed" / "cleaned_market_prices.parquet"
OUTPUT_DIR = BASE_DIR / "data" / "processed"

WEEKLY_OUTPUT = OUTPUT_DIR / "weekly_market_prices.parquet"
SUMMARY_OUTPUT = OUTPUT_DIR / "weekly_dataset_summary.csv"

MIN_RECORDS_PER_MARKET = 2000
TARGET_CROPS = ["Onion", "Potato", "Tomato"]


def load_data():
    print("\nLoading cleaned market price dataset...")

    if not INPUT_FILE.exists():
        raise FileNotFoundError(INPUT_FILE)

    df = pd.read_parquet(INPUT_FILE)

    df["Arrival_Date"] = pd.to_datetime(
        df["Arrival_Date"], errors="coerce"
    )

    for column in ["Modal_Price", "Min_Price", "Max_Price"]:
        df[column] = pd.to_numeric(df[column], errors="coerce")

    df = df.dropna(
        subset=["Arrival_Date", "Modal_Price", "Commodity", "Market"]
    )

    df = df[
        (df["Modal_Price"] > 0)
        & df["Commodity"].isin(TARGET_CROPS)
    ].copy()

    print(f"Loaded valid records: {len(df):,}")
    return df


def select_eligible_markets(df):
    print("\nSelecting eligible crop-market combinations...")

    counts = (
        df.groupby(["Commodity", "Market"])
        .size()
        .reset_index(name="record_count")
    )

    eligible = counts[
        counts["record_count"] >= MIN_RECORDS_PER_MARKET
    ].copy()

    eligible = eligible.sort_values(
        ["Commodity", "record_count"],
        ascending=[True, False]
    )

    if eligible.empty:
        raise ValueError("No eligible crop-market combinations found.")

    for crop in TARGET_CROPS:
        selected = eligible[eligible["Commodity"] == crop]

        print(f"\n{crop}: {len(selected)} eligible markets")

        for _, row in selected.iterrows():
            print(f"  {row['Market']}: {row['record_count']:,} records")

    return eligible


def build_weekly_data(df, eligible):
    print("\nBuilding corrected weekly observations...")

    keys = eligible[["Commodity", "Market"]].drop_duplicates()

    df = df.merge(
        keys,
        on=["Commodity", "Market"],
        how="inner"
    )

    # Monday-starting weeks.
    df["Week_Start"] = (
        df["Arrival_Date"]
        .dt.to_period("W-SUN")
        .dt.start_time
    )

    group_columns = [
        "State",
        "District",
        "Market",
        "Commodity",
        "Week_Start"
    ]

    # Named aggregations keep counts aligned with their exact groups.
    aggregations = {
        "Weekly_Modal_Price": ("Modal_Price", "median"),
        "Weekly_Min_Price": ("Min_Price", "min"),
        "Weekly_Max_Price": ("Max_Price", "max"),
        "Observation_Count": ("Modal_Price", "size"),
    }

    optional_columns = [
        "source_record_count",
        "variety_count",
        "grade_count",
        "review_record_count"
    ]

    for column in optional_columns:
        if column in df.columns:
            operation = (
                "sum"
                if column in [
                    "source_record_count",
                    "review_record_count"
                ]
                else "max"
            )

            aggregations[column] = (column, operation)

    weekly = (
        df.groupby(group_columns)
        .agg(**aggregations)
        .reset_index()
    )

    weekly = weekly.sort_values(
        ["Commodity", "Market", "Week_Start"]
    ).reset_index(drop=True)

    print(f"Weekly observations created: {len(weekly):,}")

    return weekly


def generate_summary(weekly):
    summary = (
        weekly.groupby(["Commodity", "Market"])
        .agg(
            weekly_observations=("Week_Start", "count"),
            first_week=("Week_Start", "min"),
            last_week=("Week_Start", "max"),
            average_price=("Weekly_Modal_Price", "mean"),
            median_price=("Weekly_Modal_Price", "median"),
            minimum_price=("Weekly_Modal_Price", "min"),
            maximum_price=("Weekly_Modal_Price", "max")
        )
        .reset_index()
    )

    return summary.sort_values(
        ["Commodity", "weekly_observations"],
        ascending=[True, False]
    )


def main():
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    df = load_data()
    eligible = select_eligible_markets(df)

    weekly = build_weekly_data(df, eligible)
    summary = generate_summary(weekly)

    weekly.to_parquet(WEEKLY_OUTPUT, index=False)
    summary.to_csv(SUMMARY_OUTPUT, index=False)

    print("\n========================================")
    print("CORRECTED WEEKLY DATASET BUILD COMPLETED")
    print("========================================")

    print(f"Weekly dataset: {WEEKLY_OUTPUT}")
    print(f"Summary report: {SUMMARY_OUTPUT}")

    print(f"\nTotal weekly observations: {len(weekly):,}")

    print("\nObservations by crop:")
    print(weekly.groupby("Commodity").size().to_string())

    print("\nTop markets by weekly observations:")
    print(
        summary.groupby("Commodity", group_keys=False)
        .head(5)[
            ["Commodity", "Market", "weekly_observations"]
        ].to_string(index=False)
    )

    print("\nPreserved columns:")
    print(weekly.columns.tolist())


if __name__ == "__main__":
    main()
