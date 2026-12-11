
import pandas as pd
from pathlib import Path

DATA_FILE = Path("ai-service/data/processed/karnataka_crop_prices.parquet")
OUTLIER_FILE = Path("ai-service/data/processed/price_outlier_candidates.csv")
OUTPUT_FILE = Path("ai-service/data/processed/outlier_context_review.csv")


def main():
    df = pd.read_parquet(DATA_FILE)
    outliers = pd.read_csv(OUTLIER_FILE)

    df["Arrival_Date"] = pd.to_datetime(df["Arrival_Date"])
    outliers["Arrival_Date"] = pd.to_datetime(outliers["Arrival_Date"])

    # Select the 15 highest flagged observations.
    samples = outliers.nlargest(15, "Modal_Price")

    context_records = []

    print("========== OUTLIER HISTORICAL CONTEXT ==========")

    for _, item in samples.iterrows():
        mask = (
            (df["Commodity"] == item["Commodity"])
            & (df["Market"] == item["Market"])
            & (df["Arrival_Date"] >= item["Arrival_Date"] - pd.Timedelta(days=30))
            & (df["Arrival_Date"] <= item["Arrival_Date"] + pd.Timedelta(days=30))
        )

        nearby = df.loc[mask].sort_values("Arrival_Date").copy()

        print(
            f"\n{item['Commodity']} | {item['Market']} | "
            f"Outlier date: {item['Arrival_Date'].date()} | "
            f"Price: {item['Modal_Price']}"
        )

        if nearby.empty:
            print("No nearby observations found.")
            continue

        print(
            nearby[
                ["Arrival_Date", "Variety", "Grade",
                 "Min_Price", "Max_Price", "Modal_Price"]
            ].to_string(index=False)
        )

        nearby["Outlier_Reference_Date"] = item["Arrival_Date"]
        nearby["Outlier_Reference_Price"] = item["Modal_Price"]
        context_records.append(nearby)

    if context_records:
        result = pd.concat(context_records, ignore_index=True)
        result = result.drop_duplicates()
        result.to_csv(OUTPUT_FILE, index=False)

        print(f"\nContext report saved: {OUTPUT_FILE}")

    print("\n========== OUTLIERS BY YEAR ==========")

    outliers["Year"] = outliers["Arrival_Date"].dt.year

    print(
        outliers.groupby(["Commodity", "Year"])
        .size()
        .unstack(fill_value=0)
        .to_string()
    )

    print("\nReview completed.")


if __name__ == "__main__":
    main()
