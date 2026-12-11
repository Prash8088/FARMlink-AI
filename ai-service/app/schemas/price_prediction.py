from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field


class PredictPriceRequest(BaseModel):
    crop: str = Field(..., min_length=2, max_length=40, description="Target crop (Tomato, Onion, or Potato)")
    market: str | None = Field(default=None, description="Specific mandi market name")
    district: str | None = Field(default=None, description="District name (used if market is omitted or for validation)")
    horizonDays: int = Field(
        default=7,
        ge=1,
        le=365,
        description="Requested forecast horizon in days (7=next observation ~7-9d avg; 14 and 21 where supported)",
    )


class HistoryPoint(BaseModel):
    date: str
    modalPrice: float
    minPrice: float | None = None
    maxPrice: float | None = None
    observationCount: int = 1
    reviewFlagCount: int = 0


class PredictPriceResponse(BaseModel):
    success: bool
    crop: str
    district: str
    market: str
    predictedPrice: float
    lowerEstimate: float | None = None
    upperEstimate: float | None = None
    intervalLevelPct: float | None = None
    empiricalTestCoveragePct: float | None = None
    intervalReliable: bool = True
    uncertaintyNote: str
    lastObservedPrice: float
    lastObservationDate: str
    expectedChangeAmount: float
    expectedChangePct: float
    trendDirection: Literal["UP", "DOWN", "STABLE"]
    requestedHorizonDays: int
    forecastHorizonSteps: int
    expectedObservationGapDays: float
    horizonLabel: str
    reliabilityCategory: Literal["High", "Moderate", "Low"]
    reliabilityReasons: list[str] = Field(default_factory=list)
    dataFreshnessWarning: str
    daysSinceLastObservation: int
    priceUnit: str
    priceUnitConfirmedInDatasetSchema: bool
    priceUnitNote: str
    modelVersion: str
    algorithm: str
    advisoryNotice: str
    directionConfidence: dict[str, Any] = Field(default_factory=dict)
    supportingStats: dict[str, Any] = Field(default_factory=dict)
    recentHistory: list[HistoryPoint] = Field(default_factory=list)


class MarketComparisonItem(BaseModel):
    crop: str
    district: str
    market: str
    lastObservedPrice: float
    lastObservationDate: str
    predictedPrice: float | None = None
    lowerEstimate: float | None = None
    upperEstimate: float | None = None
    expectedChangePct: float | None = None
    differenceFromCropMedian: float
    differenceFromCropMedianPct: float
    meanTargetGapDays: float
    pctWeeklyConsecutive7d: float
    historicalObservations: int
    reliabilityCategory: Literal["High", "Moderate", "Low"]
    dataFreshnessWarning: str
    supportsPrediction: bool


class CompareMarketsResponse(BaseModel):
    success: bool
    crop: str
    requestedHorizonDays: int
    cropLatestMedianPrice: float
    totalMarketsCompared: int
    priceUnit: str
    priceUnitConfirmedInDatasetSchema: bool
    advisoryNotice: str
    markets: list[MarketComparisonItem]


class PriceRetrainResponse(BaseModel):
    success: bool
    message: str
    metadata: dict[str, Any]
