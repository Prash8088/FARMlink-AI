
from pathlib import Path

import pandas as pd


BASE_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = BASE_DIR / "data" / "processed"

WEEKLY_FILE = DATA_DIR / "weekly_market_prices.parquet"
SOURCE_FILE = DATA_DIR / "cleaned_market_prices.parquet"


def main():
    weekly = pd.read_parquet(WEEKLY_FILE)
    source = pd.read_parquet(SOURCE_FILE)

    weekly["Week_Start"] = pd.to_datetime(weekly["Week_Start"])
    source["Arrival_Date"] = pd.to_datetime(source["Arrival_Date"])

    # Find records with missing prices or inconsistent ranges.
    anomalies = weekly[
        weekly["Weekly_Min_Price"].isna()
        | weekly["Weekly_Max_Price"].isna()
        | (weekly["Weekly_Min_Price"] > weekly["Weekly_Modal_Price"])
        | (weekly["Weekly_Modal_Price"] > weekly["Weekly_Max_Price"])
    ].copy()

    print(f"\nTotal anomalous weekly records: {len(anomalies)}")

    source_columns = [
        "State",
        "District",
        "Market",
        "Commodity",
        "Arrival_Date",
        "Min_Price",
        "Max_Price",
        "Modal_Price"
    ]

    # Include review-related fields if present in source data.
    for column in [
        "review_record_count",
        "source_record_count",
        "variety_count",
        "grade_count"
    ]:
        if column in source.columns:
            source_columns.append(column)

    for index, row in anomalies.iterrows():
        start = row["Week_Start"]
        end = start + pd.Timedelta(days=7)

        print("\n" + "=" * 65)
        print(
            f"ANOMALY: {row['Commodity']} | "
            f"{row['Market']} | Week: {start.date()}"
        )

        print("\nWeekly aggregated record:")
        print(row.to_string())

        original = source[
            (source["Commodity"] == row["Commodity"])
            & (source["Market"] == row["Market"])
            & (source["Arrival_Date"] >= start)
            & (source["Arrival_Date"] < end)
        ]

        print("\nOriginal daily source records:")
        if original.empty:
            print("No matching source records found.")
        else:
            print(
                original[source_columns]
                .sort_values("Arrival_Date")
                .to_string(index=False)
            )

    print("\n" + "=" * 65)
    print("ANOMALY INVESTIGATION COMPLETED")


if __name__ == "__main__":
    main()
