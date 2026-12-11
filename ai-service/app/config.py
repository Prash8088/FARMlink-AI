import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
SERVICE_ROOT = BASE_DIR

MODELS_DIR = BASE_DIR / "models"
MODELS_DIR.mkdir(parents=True, exist_ok=True)

# V5.0 Buyer Matching Model Paths
MODEL_PATH = Path(os.getenv("AI_MODEL_PATH", str(MODELS_DIR / "buyer_matcher_v5.joblib")))
METADATA_PATH = Path(os.getenv("AI_METADATA_PATH", str(MODELS_DIR / "model_metadata.json")))

# V6.0 Crop Price Prediction Data & Model Paths
DATA_PROCESSED_DIR = Path(
    os.getenv("PRICE_DATA_DIR", str(SERVICE_ROOT / "data" / "processed"))
)
PRICE_MODELS_DIR = Path(
    os.getenv("PRICE_MODEL_DIR", str(MODELS_DIR / "price_prediction"))
)
PRICE_MODELS_DIR.mkdir(parents=True, exist_ok=True)

PRICE_MODEL_PATH = Path(
    os.getenv("PRICE_MODEL_PATH", str(PRICE_MODELS_DIR / "price_models_v6.joblib"))
)
PRICE_METADATA_PATH = Path(
    os.getenv("PRICE_METADATA_PATH", str(PRICE_MODELS_DIR / "price_model_metadata.json"))
)

AI_SERVICE_API_KEY = os.getenv("AI_SERVICE_API_KEY", "").strip()
AI_ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "AI_ALLOWED_ORIGINS",
        "http://127.0.0.1:5000,http://localhost:5000",
    ).split(",")
    if origin.strip()
]
SERVICE_NAME = "FARMlink AI Intelligence Engine"
SERVICE_VERSION = os.getenv("AI_SERVICE_VERSION", "8.0.0")
