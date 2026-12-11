
import pandas as pd
from pathlib import Path

BASE_DIR = Path("ai-service/data/processed")

INPUT_FILE = BASE_DIR / "karnataka_crop_prices.parquet"
OUTPUT_FILE = BASE_DIR / "cleaned_market_prices.parquet"
QUALITY_FILE = BASE_DIR / "market_price_quality_report.csv"


def main():
    print("Loading extracted crop dataset...")

    df = pd.read_parquet(INPUT_FILE)

    initial_count = len(df)

    # Normalize fields
    df["Arrival_Date"] = pd.to_datetime(
        df["Arrival_Date"], errors="coerce"
    )

    for col in ["State", "District", "Market", "Commodity",
                "Variety", "Grade"]:
        df[col] = df[col].astype("string").str.strip()

    # Convert price columns to numeric
    price_columns = ["Min_Price", "Max_Price", "Modal_Price"]

    for col in price_columns:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    print(f"Initial records: {initial_count:,}")

    # Remove exact duplicate source rows only
    df = df.drop_duplicates()

    # Retain valid dates and positive modal prices
    df = df[
        df["Arrival_Date"].notna()
        & df["Modal_Price"].notna()
        & (df["Modal_Price"] > 0)
    ].copy()

    print(f"Records after basic validation: {len(df):,}")

    # Flag unusual observations identified during investigation.
    df["Quality_Flag"] = "NORMAL"

    potato_mask = (
        (df["Commodity"].str.lower() == "potato")
        & (df["Market"].str.lower() == "shimoga")
        & (df["Arrival_Date"] == pd.Timestamp("2024-07-08"))
        & (df["Modal_Price"] == 32250)
    )

    tomato_mask = (
        (df["Commodity"].str.lower() == "tomato")
        & (df["Market"].str.lower() == "kanakapura")
        & df["Arrival_Date"].isin(
            pd.to_datetime([
                "2019-05-15",
                "2019-05-16",
                "2019-05-18"
            ])
        )
        & (df["Modal_Price"] == 25000)
    )

    df.loc[potato_mask, "Quality_Flag"] = "REVIEW_SUSPECT_SPIKE"
    df.loc[tomato_mask, "Quality_Flag"] = "REVIEW_SUSPECT_SPIKE"

    print("\nQuality flags:")
    print(df["Quality_Flag"].value_counts().to_string())

    # Aggregate crop + market + date.
    # Median avoids allowing markets with many varieties
    # to dominate the market-day price.
    grouped = (
        df.groupby(
            ["State", "District", "Market", "Commodity", "Arrival_Date"],
            as_index=False
        )
        .agg(
            Modal_Price=("Modal_Price", "median"),
            Min_Price=("Min_Price", "median"),
            Max_Price=("Max_Price", "median"),
            Source_Record_Count=("Modal_Price", "size"),
            Variety_Count=("Variety", "nunique"),
            Grade_Count=("Grade", "nunique"),
            Review_Record_Count=(
                "Quality_Flag",
                lambda x: (x == "REVIEW_SUSPECT_SPIKE").sum()
            )
        )
    )

    # Keep daily market-level series in chronological order
    grouped = grouped.sort_values(
        ["Commodity", "Market", "Arrival_Date"]
    ).reset_index(drop=True)

    # Audit report: daily aggregates requiring review
    quality_report = grouped[
        grouped["Review_Record_Count"] > 0
    ].copy()

    # Save results
    grouped.to_parquet(OUTPUT_FILE, index=False)
    quality_report.to_csv(QUALITY_FILE, index=False)

    print("\n========== PREPROCESSING SUMMARY ==========")
    print(f"Source records: {initial_count:,}")
    print(f"Validated records: {len(df):,}")
    print(f"Aggregated market-day records: {len(grouped):,}")
    print(f"Review aggregates: {len(quality_report):,}")

    print("\nRecords per crop:")
    print(grouped.groupby("Commodity").size().to_string())

    print("\nUnique markets per crop:")
    print(
        grouped.groupby("Commodity")["Market"]
        .nunique()
        .to_string()
    )

    print(f"\nClean dataset: {OUTPUT_FILE}")
    print(f"Quality report: {QUALITY_FILE}")

    print("\nPreprocessing completed successfully!")


if __name__ == "__main__":
    main()
