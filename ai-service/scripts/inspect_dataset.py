
from datasets import load_dataset
from collections import Counter

DATASET_NAME = "DHIVAKARNAIDUSUNKARI/mandi-india-daily-prices-2001-2026"

print("Loading dataset from Hugging Face cache...")

ds = load_dataset(DATASET_NAME, split="train")

print("\n1. Available states:")
states = Counter(ds["State"])
for state, count in states.most_common():
    print(f"{state}: {count:,}")

print("\n2. Karnataka crop names:")
karnataka = ds.filter(
    lambda row: row["State"].strip().lower() == "karnataka"
)

crops = Counter(karnataka["Commodity"])

for crop, count in crops.most_common():
    if any(name in crop.lower() for name in ["tomato", "onion", "potato"]):
        print(f"{crop}: {count:,}")

print("\nInspection completed.")
