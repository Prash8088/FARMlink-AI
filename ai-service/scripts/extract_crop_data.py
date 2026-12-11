
from datasets import load_dataset
from collections import Counter
from pathlib import Path

DATASET_NAME = "DHIVAKARNAIDUSUNKARI/mandi-india-daily-prices-2001-2026"

OUTPUT_DIR = Path("ai-service/data/processed")
OUTPUT_FILE = OUTPUT_DIR / "karnataka_crop_prices.parquet"

TARGET_STATE = "karnataka"

TARGET_CROPS = {
    "tomato",
    "onion",
    "potato"
}

REQUIRED_COLUMNS = [
    "State",
    "District",
    "Market",
    "Commodity",
    "Variety",
    "Grade",
    "Arrival_Date",
    "Min_Price",
    "Max_Price",
    "Modal_Price",
    "Commodity_Code"
]


def main():
    print("Loading mandi dataset...")

    ds = load_dataset(
        DATASET_NAME,
        split="train"
    )

    print(f"Total source records: {len(ds):,}")

    print("\nExtracting Karnataka Tomato, Onion and Potato records...")

    filtered = ds.filter(
        lambda state, commodity: (
            state is not None
            and commodity is not None
            and state.strip().lower() == TARGET_STATE
            and commodity.strip().lower() in TARGET_CROPS
        ),
        input_columns=["State", "Commodity"],
        desc="Filtering Karnataka target crops"
    )

    print(f"\nExtracted records: {len(filtered):,}")

    filtered = filtered.select_columns(REQUIRED_COLUMNS)

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    print("\nSaving extracted dataset...")

    filtered.to_parquet(str(OUTPUT_FILE))

    print(f"\nDataset saved successfully: {OUTPUT_FILE}")

    print("\nRecords per crop:")

    crop_counts = Counter(filtered["Commodity"])

    for crop, count in crop_counts.items():
        print(f"{crop}: {count:,}")

    print("\nFirst 5 extracted records:")

    for record in filtered.select(range(min(5, len(filtered)))):
        print(record)

    print("\nExtraction completed successfully!")


if __name__ == "__main__":
    main()
