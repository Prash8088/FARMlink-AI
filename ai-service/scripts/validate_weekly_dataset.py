
from pathlib import Path

import pandas as pd


BASE_DIR = Path(__file__).resolve().parents[1]
INPUT_FILE = BASE_DIR / "data" / "processed" / "weekly_market_prices.parquet"
OUTPUT_DIR = BASE_DIR / "data" / "processed"

GAP_REPORT = OUTPUT_DIR / "weekly_gap_report.csv"


def main():
    print("\nLoading weekly dataset...")

    df = pd.read_parquet(INPUT_FILE)

    df["Week_Start"] = pd.to_datetime(df["Week_Start"])

    print(f"Total rows: {len(df):,}")
    print(f"Columns: {list(df.columns)}")

    # 1. Missing values
    print("\n1. Missing values:")
    print(df.isnull().sum().to_string())

    # 2. Invalid prices
    price_columns = [
        "Weekly_Modal_Price",
        "Weekly_Min_Price",
        "Weekly_Max_Price"
    ]

    print("\n2. Invalid price checks:")

    for column in price_columns:
        invalid = (
            df[column].isna()
            | (df[column] <= 0)
        ).sum()

        print(f"{column}: {invalid:,} invalid records")

    # 3. Duplicate crop-market-week combinations
    print("\n3. Duplicate checks:")

    keys = [
        "State",
        "District",
        "Market",
        "Commodity",
        "Week_Start"
    ]

    duplicate_count = df.duplicated(
        subset=keys,
        keep=False
    ).sum()

    print(f"Duplicate weekly keys: {duplicate_count:,}")

    # 4. Price range consistency
    inconsistent = df[
        (df["Weekly_Min_Price"] > df["Weekly_Modal_Price"])
        | (df["Weekly_Modal_Price"] > df["Weekly_Max_Price"])
    ]

    print(
        "Weekly price range inconsistencies: "
        f"{len(inconsistent):,}"
    )

    # 5. Weekly observation gaps
    print("\n4. Analyzing missing weeks...")

    df = df.sort_values(
        ["Commodity", "Market", "Week_Start"]
    )

    gap_rows = []

    for (crop, market), group in df.groupby(
        ["Commodity", "Market"]
    ):
        dates = group["Week_Start"].drop_duplicates().sort_values()

        if len(dates) < 2:
            continue

        week_differences = dates.diff().dt.days.dropna()

        missing_weeks = (
            (week_differences // 7) - 1
        ).clip(lower=0)

        gap_rows.append({
            "Commodity": crop,
            "Market": market,
            "weekly_observations": len(dates),
            "first_week": dates.min(),
            "last_week": dates.max(),
            "weeks_with_gaps": int((missing_weeks > 0).sum()),
            "total_missing_weeks_between_observations": int(
                missing_weeks.sum()
            ),
            "largest_gap_days": int(week_differences.max())
        })

    gap_report = pd.DataFrame(gap_rows)

    gap_report = gap_report.sort_values(
        ["Commodity", "total_missing_weeks_between_observations"],
        ascending=[True, False]
    )

    gap_report.to_csv(GAP_REPORT, index=False)

    print("\nGap report by crop and market:")
    print(gap_report.to_string(index=False))

    # 6. Review flags
    if "review_record_count" in df.columns:
        review_total = df["review_record_count"].fillna(0).sum()
        print(
            "\n5. Weekly records containing flagged source observations: "
            f"{int(review_total):,}"
        )

    print("\n========================================")
    print("WEEKLY DATASET VALIDATION COMPLETED")
    print("========================================")

    print(f"Gap report saved to: {GAP_REPORT}")


if __name__ == "__main__":
    main()
