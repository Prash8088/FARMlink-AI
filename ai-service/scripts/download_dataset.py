
from datasets import load_dataset

print("Loading FARMlink mandi price dataset...")

ds = load_dataset(
    "DHIVAKARNAIDUSUNKARI/mandi-india-daily-prices-2001-2026"
)

print("\nDataset loaded successfully!")
print(ds)

print("\nDataset columns:")
print(ds["train"].column_names)

print("\nFirst 5 records:")
print(ds["train"][:5])
