# FARMlink AI — Python FastAPI Intelligence Service (V5.0 + V6.0)

Standalone ML microservice powering:
1. **V5.0 Intelligent Buyer Matching Engine** (`/api/v1/match/*`)
2. **V6.0 Crop Price Prediction System** (`/api/v1/price-prediction/*`)

---

## 1. V6.0 Crop Price Prediction Architecture

- **Data Validation**: `scripts/validate_forecasting_data.py` validates `karnataka_crop_prices.parquet`, `cleaned_market_prices.parquet` (256,345 rows), `weekly_market_prices.parquet` (46,940 rows), and `forecasting_features.parquet` (46,499 rows across 49 crop-market pairs), outputting:
  - `data/processed/forecasting_validation_report.csv`
  - `data/processed/forecast_target_gap_report.csv`
  - `data/processed/forecast_market_readiness.csv`
- **Feature Pipeline (`app/services/price_features.py`)**: Builds strictly causal origin-safe features at week $t$ (current price, lags 1/2/4/8, 4w/8w rolling means & stds, multi-window momentum, volatility CV, expanding causal median, prior-year seasonal same-month average, 52-week seasonal lag, cyclical calendar encodings, and market/district identity). Shared identically between offline training and live prediction to prevent training-serving skew.
- **Model Training & Persistence (`app/services/price_trainer.py`, `scripts/train_price_models.py`)**:
  - Uses strict non-overlapping chronological splits (`train: <= 2019-01-14`, `val: 2019-01-21 to 2022-03-21`, `test: 2022-03-28 to 2025-11-03`).
  - Evaluates `Naive_LastObs`, `Naive_Seasonal52w`, `Ridge_LogRatio`, `RandomForest_LogRatio`, `GradientBoosting_LogRatio`, `HistGBR_Global_L2`, `HistGBR_Global_L1`, and `HistGBR_PerCrop_L1`.
  - Persists per-crop point (`L1`) and conformal-calibrated quantile (`0.10`, `0.90`) bundles into `models/price_prediction/price_models_v6.joblib` and `models/price_prediction/price_model_metadata.json`, plus CSV benchmark reports.

## 2. Environment Variables

- `AI_SERVICE_API_KEY`: Optional shared secret enforced via `x-ai-service-key` header.
- `PRICE_DATA_DIR`: Override path to processed Parquet files (default: `ai-service/data/processed`).
- `PRICE_MODEL_DIR`: Override path to V6 model artifacts (default: `ai-service/models/price_prediction`).

## 3. Running & Retraining

```powershell
# Install / verify dependencies
.\ai-service\.venv\Scripts\python.exe -m pip install -r ai-service\requirements.txt

# Validate processed datasets
.\ai-service\.venv\Scripts\python.exe ai-service\scripts\validate_forecasting_data.py

# Train, benchmark & persist V6 price models
.\ai-service\.venv\Scripts\python.exe ai-service\scripts\train_price_models.py

# Start FastAPI microservice on port 8000
Push-Location ai-service
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
Pop-Location

# Run Python unit & endpoint tests (V5 + V6)
$env:PYTHONPATH="ai-service"; .\ai-service\.venv\Scripts\python.exe -m pytest ai-service\tests -v
```

## 4. API Examples

**Predict Crop Price (`POST /api/v1/price-prediction/predict`)**:
```json
{
  "crop": "Tomato",
  "market": "Kolar",
  "horizonDays": 7
}
```

## 5. Known Dataset & Model Limitations

- Source dataset (`DHIVAKARNAIDUSUNKARI/mandi-india-daily-prices-2001-2026`, AGMARKNET / data.gov.in GODL-India) ends on **2026-04-18** overall (`2025-11-03` for the 49 high-volume weekly mandis) and is **not a live market feed**.
- No arrivals quantity column exists in the dataset; prices are unweighted median modal values.
- The dataset schema omits an explicit `Price_Unit` column (`INR/quintal` is AGMARKNET convention, flagged transparently via `priceUnitConfirmedInDatasetSchema: false`).
- Reporting gaps vary across markets (`1-7d` covers ~93.7% of supervised transitions); longer multi-week hiatuses decrease forecast precision and widen uncertainty.
