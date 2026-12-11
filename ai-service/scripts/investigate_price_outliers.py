
import pandas as pd
from pathlib import Path

INPUT_FILE = Path("ai-service/data/processed/karnataka_crop_prices.parquet")
OUTPUT_DIR = Path("ai-service/data/processed")
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


def main():
    df = pd.read_parquet(INPUT_FILE)

    df["Arrival_Date"] = pd.to_datetime(
        df["Arrival_Date"], errors="coerce"
    )

    print("========== PRICE PERCENTILES ==========")

    for crop, group in df.groupby("Commodity"):
        prices = group["Modal_Price"]

        print(f"\n{crop}")
        print(
            prices.quantile(
                [0, 0.01, 0.05, 0.25, 0.50, 0.75, 0.95, 0.99, 1]
            ).to_string()
        )

    print("\n========== IQR OUTLIER ANALYSIS ==========")

    flagged_groups = []

    for crop, group in df.groupby("Commodity"):
        q1 = group["Modal_Price"].quantile(0.25)
        q3 = group["Modal_Price"].quantile(0.75)
        iqr = q3 - q1

        lower = max(0, q1 - 1.5 * iqr)
        upper = q3 + 1.5 * iqr

        flagged = group[
            (group["Modal_Price"] < lower)
            | (group["Modal_Price"] > upper)
        ].copy()

        flagged["IQR_Lower_Bound"] = lower
        flagged["IQR_Upper_Bound"] = upper

        flagged_groups.append(flagged)

        print(f"\n{crop}")
        print(f"Lower threshold: {lower:.2f}")
        print(f"Upper threshold: {upper:.2f}")
        print(f"Flagged records: {len(flagged):,}")

    outliers = pd.concat(flagged_groups, ignore_index=True)

    outlier_file = OUTPUT_DIR / "price_outlier_candidates.csv"
    outliers.sort_values(
        "Modal_Price", ascending=False
    ).to_csv(outlier_file, index=False)

    print(f"\nFlagged records saved to: {outlier_file}")

    print("\n========== HIGHEST PRICE OBSERVATIONS ==========")

    columns = [
        "Commodity",
        "District",
        "Market",
        "Variety",
        "Grade",
        "Arrival_Date",
        "Min_Price",
        "Max_Price",
        "Modal_Price"
    ]

    print(
        df.nlargest(20, "Modal_Price")[columns].to_string(index=False)
    )

    print("\n========== YEARLY RECORD COVERAGE ==========")

    df["Year"] = df["Arrival_Date"].dt.year

    print(
        df.groupby(["Commodity", "Year"])
        .size()
        .unstack(fill_value=0)
        .to_string()
    )

    print("\nOutlier investigation completed.")


if __name__ == "__main__":
    main()
