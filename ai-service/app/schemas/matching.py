from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field


class ProductInput(BaseModel):
    productId: str
    cropName: str
    category: str
    qualityGrade: str = "Grade A (Premium)"
    quantityQuintals: float = Field(..., gt=0)
    pricePerUnitQuintal: float = Field(..., gt=0)
    state: str = ""
    district: str = ""
    village: str = ""
    harvestDate: Optional[str] = None


class BuyerPreferencesInput(BaseModel):
    preferredCategories: List[str] = Field(default_factory=list)
    preferredCrops: List[str] = Field(default_factory=list)
    preferredGrades: List[str] = Field(default_factory=list)
    minQuantityQuintals: Optional[float] = None
    maxQuantityQuintals: Optional[float] = None
    maxPricePerQuintal: Optional[float] = None
    preferredStates: List[str] = Field(default_factory=list)
    preferredDistricts: List[str] = Field(default_factory=list)
    maxDistanceKm: Optional[float] = None
    isActivelySourcing: bool = True


class GeoMetricsInput(BaseModel):
    distanceKm: float = Field(default=350.0, ge=0)
    sameDistrict: bool = False
    sameState: bool = False
    distanceSource: str = "geodesic_road_estimate"


class BuyerHistoryInput(BaseModel):
    totalOrders: int = 0
    completedOrders: int = 0
    acceptedOrders: int = 0
    rejectedOrCancelledOrders: int = 0
    categoryOrdersCount: int = 0
    avgAgreedPriceRatio: float = 1.0
    lastOrderDaysAgo: Optional[int] = None


class BuyerCandidateInput(BaseModel):
    buyerId: str
    fullName: str = ""
    businessName: str = ""
    businessType: str = ""
    state: str = ""
    district: str = ""
    isVerified: bool = False
    preferences: BuyerPreferencesInput = Field(default_factory=BuyerPreferencesInput)
    geo: GeoMetricsInput = Field(default_factory=GeoMetricsInput)
    history: BuyerHistoryInput = Field(default_factory=BuyerHistoryInput)


class MatchBuyersRequest(BaseModel):
    product: ProductInput
    candidates: List[BuyerCandidateInput] = Field(default_factory=list)
    topK: int = Field(default=10, ge=1, le=50)


class ProductCandidateForBuyer(BaseModel):
    product: ProductInput
    farmerName: str = ""
    geo: GeoMetricsInput = Field(default_factory=GeoMetricsInput)


class MatchProductsRequest(BaseModel):
    buyer: BuyerCandidateInput
    products: List[ProductCandidateForBuyer] = Field(default_factory=list)
    topK: int = Field(default=10, ge=1, le=50)


class CompatibilityBreakdown(BaseModel):
    cropScore: float
    priceScore: float
    quantityScore: float
    qualityScore: float
    locationScore: float
    reliabilityScore: float


class BuyerMatchResult(BaseModel):
    buyerId: str
    businessName: str
    businessType: str
    state: str
    district: str
    isVerified: bool
    matchScore: float
    confidence: float
    predictedConversionProb: float
    tier: str
    estimatedDistanceKm: float
    compatibilityBreakdown: CompatibilityBreakdown
    matchReasons: List[str]


class ProductMatchResult(BaseModel):
    productId: str
    cropName: str
    category: str
    farmerName: str
    state: str
    district: str
    quantityQuintals: float
    pricePerUnitQuintal: float
    qualityGrade: str
    matchScore: float
    confidence: float
    predictedConversionProb: float
    tier: str
    estimatedDistanceKm: float
    compatibilityBreakdown: CompatibilityBreakdown
    matchReasons: List[str]


class MatchResponse(BaseModel):
    success: bool = True
    modelVersion: str
    scoringMode: str
    totalCandidates: int
    matches: List[Dict[str, Any]]


class TrainingExampleInput(BaseModel):
    product: ProductInput
    buyer: BuyerCandidateInput
    label: int = Field(..., ge=0, le=1)


class RetrainRequest(BaseModel):
    interactions: List[TrainingExampleInput] = Field(default_factory=list)
