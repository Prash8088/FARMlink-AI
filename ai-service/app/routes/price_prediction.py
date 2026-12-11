from __future__ import annotations

from fastapi import APIRouter, Header, HTTPException, Query

from app.config import AI_SERVICE_API_KEY
from app.schemas.price_prediction import (
    CompareMarketsResponse,
    PredictPriceRequest,
    PredictPriceResponse,
    PriceRetrainResponse,
)
from app.services.price_predictor import PredictionServiceError, price_predictor_instance
from app.services.price_trainer import train_and_evaluate_price_models

router = APIRouter(prefix="/api/v1/price-prediction", tags=["Crop Price Prediction (V6.0)"])


def _verify_service_key(x_ai_service_key: str | None) -> None:
    if AI_SERVICE_API_KEY and x_ai_service_key != AI_SERVICE_API_KEY:
        raise HTTPException(status_code=401, detail="Invalid AI service key")


@router.get("/health")
def price_prediction_health():
    return price_predictor_instance.get_health()


@router.get("/markets")
def get_supported_markets(
    crop: str | None = Query(default=None),
    district: str | None = Query(default=None),
    x_ai_service_key: str | None = Header(default=None),
):
    _verify_service_key(x_ai_service_key)
    try:
        return price_predictor_instance.get_markets(crop=crop, district=district)
    except PredictionServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.get("/history")
def get_market_history(
    crop: str = Query(..., description="Tomato, Onion, or Potato"),
    market: str | None = Query(default=None),
    district: str | None = Query(default=None),
    startDate: str | None = Query(default=None),
    endDate: str | None = Query(default=None),
    limit: int = Query(default=104, ge=1, le=2000),
    x_ai_service_key: str | None = Header(default=None),
):
    _verify_service_key(x_ai_service_key)
    try:
        return price_predictor_instance.get_history(
            crop=crop,
            market=market,
            district=district,
            start_date=startDate,
            end_date=endDate,
            limit=limit,
        )
    except PredictionServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/predict", response_model=PredictPriceResponse)
def predict_crop_price(
    payload: PredictPriceRequest,
    x_ai_service_key: str | None = Header(default=None),
):
    _verify_service_key(x_ai_service_key)
    try:
        return price_predictor_instance.predict(
            crop=payload.crop,
            market=payload.market,
            district=payload.district,
            horizon_days=payload.horizonDays,
        )
    except PredictionServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.get("/compare-markets", response_model=CompareMarketsResponse)
def compare_markets(
    crop: str = Query(..., description="Tomato, Onion, or Potato"),
    district: str | None = Query(default=None),
    horizonDays: int = Query(default=7, ge=1, le=365),
    limit: int = Query(default=25, ge=1, le=50),
    x_ai_service_key: str | None = Header(default=None),
):
    _verify_service_key(x_ai_service_key)
    try:
        return price_predictor_instance.compare_markets(
            crop=crop,
            district=district,
            horizon_days=horizonDays,
            limit=limit,
        )
    except PredictionServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.get("/metrics")
def get_model_metrics(x_ai_service_key: str | None = Header(default=None)):
    _verify_service_key(x_ai_service_key)
    try:
        return price_predictor_instance.get_metrics_summary()
    except PredictionServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/retrain", response_model=PriceRetrainResponse)
def retrain_price_models(x_ai_service_key: str | None = Header(default=None)):
    _verify_service_key(x_ai_service_key)
    try:
        metadata = train_and_evaluate_price_models()
        price_predictor_instance.reload()
        return {
            "success": True,
            "message": "Crop price prediction models retrained and evaluated chronologically.",
            "metadata": metadata,
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Model retraining failed: {exc}") from exc
