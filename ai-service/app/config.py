import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
MODELS_DIR = BASE_DIR / "models"
MODELS_DIR.mkdir(parents=True, exist_ok=True)

MODEL_PATH = Path(os.getenv("AI_MODEL_PATH", str(MODELS_DIR / "buyer_matcher_v5.joblib")))
METADATA_PATH = Path(os.getenv("AI_METADATA_PATH", str(MODELS_DIR / "model_metadata.json")))
AI_SERVICE_API_KEY = os.getenv("AI_SERVICE_API_KEY", "").strip()
SERVICE_NAME = "FARMlink AI Buyer Matching Engine"
SERVICE_VERSION = "5.0.0"
