
from pathlib import Path

import pandas as pd
import numpy as np

# --------------------------------------------------
# PATHS
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parents[1]

INPUT_FILE = BASE_DIR / "data" / "processed" / "cleaned_market_prices.parquet"
OUTPUT_DIR = BASE_DIR / "data" / "processed"

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

print("Loading cleaned market price dataset...")

df = pd.read_parquet(INPUT_FILE)

df["Arrival_Date"] = pd.to_datetime(df["Arrival_Date"], errors="coerce")
df["Modal_Price"] = pd.to_numeric(df["Modal_Price"], errors="coerce")

df = df.dropna(subset=["Arrival_Date", "Modal_Price"])
df = df.sort_values("Arrival_Date")

print(f"Total records: {len(df):,}")
print(f"Crops: {df['Commodity'].nunique()}")
print(f"Markets: {df['Market'].nunique()}")

# --------------------------------------------------
# 1. OVERALL DATE COVERAGE
# --------------------------------------------------

print("\n========== DATE COVERAGE ==========")

print("First date:", df["Arrival_Date"].min().date())
print("Last date:", df["Arrival_Date"].max().date())

coverage = (
    df.groupby("Commodity")
    .agg(
        Records=("Modal_Price", "count"),
        First_Date=("Arrival_Date", "min"),
        Last_Date=("Arrival_Date", "max"),
        Markets=("Market", "nunique"),
    )
    .reset_index()
)

print("\nCrop-wise coverage:")
print(coverage.to_string(index=False))

coverage.to_csv(OUTPUT_DIR / "crop_date_coverage.csv", index=False)

# --------------------------------------------------
# 2. YEAR-WISE RECORD COUNTS
# --------------------------------------------------

print("\n========== YEAR-WISE COVERAGE ==========")

df["Year"] = df["Arrival_Date"].dt.year

yearly = (
    df.groupby(["Commodity", "Year"])
    .size()
    .reset_index(name="Records")
)

print(yearly.to_string(index=False))

yearly.to_csv(OUTPUT_DIR / "yearly_record_counts.csv", index=False)

# --------------------------------------------------
# 3. MONTHLY PRICE TRENDS
# --------------------------------------------------

print("\n========== MONTHLY PRICE TRENDS ==========")

df["Month"] = df["Arrival_Date"].dt.month
df["YearMonth"] = df["Arrival_Date"].dt.to_period("M").astype(str)

monthly = (
    df.groupby(["Commodity", "YearMonth"])
    .agg(
        Average_Price=("Modal_Price", "mean"),
        Median_Price=("Modal_Price", "median"),
        Minimum_Price=("Modal_Price", "min"),
        Maximum_Price=("Modal_Price", "max"),
        Market_Days=("Arrival_Date", "nunique"),
    )
    .reset_index()
)

monthly.to_csv(OUTPUT_DIR / "monthly_price_trends.csv", index=False)

print("Monthly trend report saved.")

# --------------------------------------------------
# 4. SEASONAL PRICE ANALYSIS
# --------------------------------------------------

print("\n========== SEASONAL ANALYSIS ==========")

seasonal = (
    df.groupby(["Commodity", "Month"])
    .agg(
        Average_Price=("Modal_Price", "mean"),
        Median_Price=("Modal_Price", "median"),
        Observations=("Modal_Price", "count"),
    )
    .reset_index()
)

print(seasonal.to_string(index=False))

seasonal.to_csv(OUTPUT_DIR / "seasonal_price_analysis.csv", index=False)

# --------------------------------------------------
# 5. MARKET HISTORY AND ACTIVITY
# --------------------------------------------------

print("\n========== MARKET ACTIVITY ==========")

market_history = (
    df.groupby(["Commodity", "Market", "District"])
    .agg(
        Records=("Modal_Price", "count"),
        First_Date=("Arrival_Date", "min"),
        Last_Date=("Arrival_Date", "max"),
        Median_Price=("Modal_Price", "median"),
        Average_Price=("Modal_Price", "mean"),
        Active_Months=("YearMonth", "nunique"),
    )
    .reset_index()
)

market_history = market_history.sort_values(
    ["Commodity", "Records"],
    ascending=[True, False],
)

print("\nTop 10 markets by historical records for each crop:")

for crop in sorted(market_history["Commodity"].unique()):
    print(f"\n{crop}")
    crop_markets = market_history[
        market_history["Commodity"] == crop
    ].head(10)

    print(
        crop_markets[
            ["Market", "District", "Records", "Active_Months"]
        ].to_string(index=False)
    )

market_history.to_csv(
    OUTPUT_DIR / "market_history_analysis.csv",
    index=False,
)

# --------------------------------------------------
# 6. MISSING-DATE ANALYSIS
# --------------------------------------------------

print("\n========== MISSING-DATE ANALYSIS ==========")

missing_results = []

for (crop, market, district), group in df.groupby(
    ["Commodity", "Market", "District"]
):
    dates = group["Arrival_Date"].drop_duplicates().sort_values()

    if len(dates) < 2:
        continue

    full_range = pd.date_range(
        start=dates.min(),
        end=dates.max(),
        freq="D",
    )

    missing_days = len(full_range) - len(dates)

    missing_results.append({
        "Commodity": crop,
        "Market": market,
        "District": district,
        "Observed_Days": len(dates),
        "Missing_Calendar_Days": missing_days,
        "Coverage_Percentage": round(
            len(dates) / len(full_range) * 100, 2
        ),
        "First_Date": dates.min(),
        "Last_Date": dates.max(),
    })

missing_df = pd.DataFrame(missing_results)

if not missing_df.empty:
    missing_df = missing_df.sort_values(
        "Coverage_Percentage",
        ascending=False,
    )

    print("\nBest-covered market histories:")
    print(missing_df.head(15).to_string(index=False))

    print("\nLowest-covered market histories:")
    print(missing_df.tail(15).to_string(index=False))

missing_df.to_csv(
    OUTPUT_DIR / "market_missing_date_analysis.csv",
    index=False,
)

# --------------------------------------------------
# 7. MODEL TRAINING CANDIDATE MARKETS
# --------------------------------------------------

print("\n========== TRAINING CANDIDATE MARKETS ==========")

candidate_summary = (
    market_history.groupby("Commodity")
    .agg(
        Total_Markets=("Market", "nunique"),
        Markets_500_Records=("Records", lambda x: (x >= 500).sum()),
        Markets_1000_Records=("Records", lambda x: (x >= 1000).sum()),
        Markets_2000_Records=("Records", lambda x: (x >= 2000).sum()),
    )
    .reset_index()
)

print(candidate_summary.to_string(index=False))

candidate_summary.to_csv(
    OUTPUT_DIR / "training_market_candidates.csv",
    index=False,
)

# --------------------------------------------------
# 8. FINAL SUMMARY
# --------------------------------------------------

print("\n========== TIME-SERIES ANALYSIS COMPLETE ==========")

print(f"Total records analyzed: {len(df):,}")
print(f"Unique crops: {df['Commodity'].nunique()}")
print(f"Unique markets: {df['Market'].nunique()}")

print("\nReports saved in:")
print(OUTPUT_DIR)

print("\nGenerated reports:")
print("- crop_date_coverage.csv")
print("- yearly_record_counts.csv")
print("- monthly_price_trends.csv")
print("- seasonal_price_analysis.csv")
print("- market_history_analysis.csv")
print("- market_missing_date_analysis.csv")
print("- training_market_candidates.csv")
