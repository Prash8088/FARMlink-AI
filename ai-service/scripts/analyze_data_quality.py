
import pandas as pd
from pathlib import Path

INPUT_FILE = Path("ai-service/data/processed/karnataka_crop_prices.parquet")

def main():
    print("Loading extracted Karnataka crop dataset...")

    df = pd.read_parquet(INPUT_FILE)

    print("\n========== DATASET OVERVIEW ==========")
    print(f"Total records: {len(df):,}")
    print(f"Total columns: {len(df.columns)}")
    print(f"Memory usage: {df.memory_usage(deep=True).sum() / (1024 ** 2):.2f} MB")

    # 1. Missing values
    print("\n========== MISSING VALUES ==========")
    missing = df.isnull().sum()

    for column, count in missing.items():
        percentage = count / len(df) * 100
        print(f"{column}: {count:,} ({percentage:.2f}%)")

    # 2. Crop distribution
    print("\n========== CROP DISTRIBUTION ==========")
    print(df["Commodity"].value_counts().to_string())

    # 3. Date range
    df["Arrival_Date"] = pd.to_datetime(
        df["Arrival_Date"], errors="coerce"
    )

    print("\n========== DATE RANGE BY CROP ==========")

    for crop, group in df.groupby("Commodity"):
        print(
            f"{crop}: "
            f"{group['Arrival_Date'].min().date()} to "
            f"{group['Arrival_Date'].max().date()} | "
            f"{len(group):,} records"
        )

    # 4. Invalid prices
    price_columns = ["Min_Price", "Max_Price", "Modal_Price"]

    print("\n========== INVALID PRICE CHECK ==========")

    for column in price_columns:
        invalid = (
            df[column].isna()
            | (df[column] <= 0)
        )
        print(f"{column} missing/zero/negative: {invalid.sum():,}")

    # 5. Price relationship checks
    invalid_order = (
        (df["Min_Price"] > df["Max_Price"])
        | (df["Modal_Price"] < df["Min_Price"])
        | (df["Modal_Price"] > df["Max_Price"])
    )

    print(
        "\nRecords violating Min <= Modal <= Max:",
        f"{invalid_order.sum():,}"
    )

    # 6. Exact duplicate rows
    exact_duplicates = df.duplicated().sum()

    print("\n========== DUPLICATE CHECK ==========")
    print(f"Exact duplicate rows: {exact_duplicates:,}")

    # Diagnostic only: different varieties/grades may share this key.
    market_date_duplicates = df.duplicated(
        subset=["Commodity", "Market", "Arrival_Date"],
        keep=False
    ).sum()

    print(
        "Rows sharing crop + market + date:",
        f"{market_date_duplicates:,}"
    )

    # 7. Market coverage
    print("\n========== MARKET COVERAGE ==========")

    for crop, group in df.groupby("Commodity"):
        print(
            f"{crop}: "
            f"{group['Market'].nunique():,} markets | "
            f"{group['District'].nunique():,} districts"
        )

    # 8. Price statistics
    print("\n========== MODAL PRICE STATISTICS ==========")

    print(
        df.groupby("Commodity")["Modal_Price"]
        .describe()
        .round(2)
        .to_string()
    )

    print("\nData quality analysis completed.")


if __name__ == "__main__":
    main()
