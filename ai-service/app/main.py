from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.config import AI_SERVICE_API_KEY, SERVICE_NAME, SERVICE_VERSION
from app.routes.price_prediction import router as price_prediction_router
from app.schemas.matching import (
    MatchBuyersRequest,
    MatchProductsRequest,
    MatchResponse,
    RetrainRequest,
)
from app.services.scorer import scorer_instance
from app.services.trainer import train_and_persist_model

app = FastAPI(title=SERVICE_NAME, version=SERVICE_VERSION)
app.include_router(price_prediction_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:5000", "http://localhost:5000"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


def verify_service_key(x_ai_service_key: str | None) -> None:
    if AI_SERVICE_API_KEY and x_ai_service_key != AI_SERVICE_API_KEY:
        raise HTTPException(status_code=401, detail="Invalid AI service key")


@app.get("/health")
def health_check():
    from app.services.price_predictor import price_predictor_instance
    return {
        "status": "healthy",
        "service": SERVICE_NAME,
        "version": SERVICE_VERSION,
        "modelLoaded": scorer_instance.model is not None,
        "modelMetadata": scorer_instance.metadata,
        "pricePredictionReady": price_predictor_instance.is_ready,
    }


@app.post("/api/v1/match/buyers", response_model=MatchResponse)
def match_buyers_for_product(
    payload: MatchBuyersRequest,
    x_ai_service_key: str | None = Header(default=None),
):
    verify_service_key(x_ai_service_key)
    result = scorer_instance.rank_buyers_for_product(
        product=payload.product,
        candidates=payload.candidates,
        top_k=payload.topK,
    )
    return MatchResponse(success=True, **result)


@app.post("/api/v1/match/products", response_model=MatchResponse)
def match_products_for_buyer(
    payload: MatchProductsRequest,
    x_ai_service_key: str | None = Header(default=None),
):
    verify_service_key(x_ai_service_key)
    result = scorer_instance.rank_products_for_buyer(
        buyer=payload.buyer,
        product_items=payload.products,
        top_k=payload.topK,
    )
    return MatchResponse(success=True, **result)


@app.post("/api/v1/model/retrain")
def retrain_model(
    payload: RetrainRequest,
    x_ai_service_key: str | None = Header(default=None),
):
    verify_service_key(x_ai_service_key)
    metadata = train_and_persist_model(live_interactions=payload.interactions)
    scorer_instance.reload()
    return {
        "success": True,
        "message": "Scikit-learn buyer matching model retrained successfully",
        "metadata": metadata,
    }
