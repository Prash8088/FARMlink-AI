import json
from typing import List, Dict, Any, Tuple
import joblib
import numpy as np

from app.config import MODEL_PATH, METADATA_PATH
from app.schemas.matching import ProductInput, BuyerCandidateInput, ProductCandidateForBuyer
from app.services.feature_builder import build_feature_dataframe
from app.services.trainer import train_and_persist_model


class BuyerMatchScorer:
    def __init__(self):
        self.model = None
        self.metadata: Dict[str, Any] = {}
        self.load_or_initialize()

    def load_or_initialize(self) -> None:
        if not MODEL_PATH.exists():
            self.metadata = train_and_persist_model()
        self.model = joblib.load(MODEL_PATH)
        if METADATA_PATH.exists():
            self.metadata = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
        else:
            self.metadata = {"modelVersion": "v5.0-gbrt"}

    def reload(self) -> None:
        self.model = joblib.load(MODEL_PATH)
        if METADATA_PATH.exists():
            self.metadata = json.loads(METADATA_PATH.read_text(encoding="utf-8"))

    @staticmethod
    def _compute_heuristic_score(row: Dict[str, float]) -> float:
        base = (
            0.27 * row["category_match"]
            + 0.14 * row["crop_keyword_sim"]
            + 0.21 * row["price_fit"]
            + 0.15 * row["quantity_fit"]
            + 0.08 * row["quality_fit"]
            + 0.10 * row["location_score"]
            + 0.05 * row["buyer_reliability"]
        )
        if row["is_actively_sourcing"] < 0.5:
            base *= 0.35
        return float(np.clip(base, 0.0, 1.0))

    @staticmethod
    def _classify_tier(score: float) -> str:
        if score >= 78.0:
            return "TOP_MATCH"
        if score >= 60.0:
            return "STRONG_FIT"
        if score >= 42.0:
            return "MODERATE_FIT"
        return "LOW_FIT"

    def _score_pairs(
        self, pairs: List[Tuple[ProductInput, BuyerCandidateInput]]
    ) -> Tuple[np.ndarray, np.ndarray, np.ndarray, List[Dict[str, float]], List[List[str]]]:
        df, reasons_list = build_feature_dataframe(pairs)
        rows = df.to_dict(orient="records")
        heuristic_probs = np.array([self._compute_heuristic_score(r) for r in rows], dtype=float)

        if self.model is not None:
            ml_probs = self.model.predict_proba(df)[:, 1]
            # Hybrid blend: 55% Scikit-learn probability + 45% domain compatibility score
            blended_probs = 0.55 * ml_probs + 0.45 * heuristic_probs
        else:
            ml_probs = heuristic_probs
            blended_probs = heuristic_probs

        # Apply sourcing active gate so paused buyers are never ranked above active ones
        active_mask = np.array([r["is_actively_sourcing"] for r in rows], dtype=float)
        final_probs = np.where(active_mask < 0.5, blended_probs * 0.4, blended_probs)
        final_scores = np.round(np.clip(final_probs * 100.0, 0.0, 99.5), 1)
        return final_scores, ml_probs, heuristic_probs, rows, reasons_list

    def rank_buyers_for_product(
        self, product: ProductInput, candidates: List[BuyerCandidateInput], top_k: int = 10
    ) -> Dict[str, Any]:
        if not candidates:
            return {
                "modelVersion": self.metadata.get("modelVersion", "v5.0-gbrt"),
                "scoringMode": "hybrid_ml",
                "totalCandidates": 0,
                "matches": [],
            }

        pairs = [(product, buyer) for buyer in candidates]
        final_scores, ml_probs, _, rows, reasons_list = self._score_pairs(pairs)

        results = []
        for idx, buyer in enumerate(candidates):
            r = rows[idx]
            score = float(final_scores[idx])
            confidence = round(
                float(np.clip(0.55 + 0.35 * r["has_explicit_prefs"] + 0.10 * min(buyer.history.totalOrders / 5.0, 1.0), 0.5, 0.98)),
                2,
            )
            results.append(
                {
                    "buyerId": buyer.buyerId,
                    "businessName": buyer.businessName or buyer.fullName,
                    "businessType": buyer.businessType or "Commercial Agro Buyer",
                    "state": buyer.state,
                    "district": buyer.district,
                    "isVerified": buyer.isVerified,
                    "matchScore": score,
                    "confidence": confidence,
                    "predictedConversionProb": round(float(ml_probs[idx]), 4),
                    "tier": self._classify_tier(score),
                    "estimatedDistanceKm": round(float(buyer.geo.distanceKm), 1),
                    "compatibilityBreakdown": {
                        "cropScore": round(float((0.6 * r["category_match"] + 0.4 * r["crop_keyword_sim"]) * 100), 1),
                        "priceScore": round(float(r["price_fit"] * 100), 1),
                        "quantityScore": round(float(r["quantity_fit"] * 100), 1),
                        "qualityScore": round(float(r["quality_fit"] * 100), 1),
                        "locationScore": round(float(r["location_score"] * 100), 1),
                        "reliabilityScore": round(float(r["buyer_reliability"] * 100), 1),
                    },
                    "matchReasons": reasons_list[idx],
                }
            )

        results.sort(key=lambda x: x["matchScore"], reverse=True)
        return {
            "modelVersion": self.metadata.get("modelVersion", "v5.0-gbrt"),
            "scoringMode": "hybrid_ml",
            "totalCandidates": len(candidates),
            "matches": results[:top_k],
        }

    def rank_products_for_buyer(
        self, buyer: BuyerCandidateInput, product_items: List[ProductCandidateForBuyer], top_k: int = 10
    ) -> Dict[str, Any]:
        if not product_items:
            return {
                "modelVersion": self.metadata.get("modelVersion", "v5.0-gbrt"),
                "scoringMode": "hybrid_ml",
                "totalCandidates": 0,
                "matches": [],
            }

        pairs: List[Tuple[ProductInput, BuyerCandidateInput]] = []
        for item in product_items:
            buyer_with_geo = buyer.model_copy(update={"geo": item.geo})
            pairs.append((item.product, buyer_with_geo))

        final_scores, ml_probs, _, rows, reasons_list = self._score_pairs(pairs)

        results = []
        for idx, item in enumerate(product_items):
            r = rows[idx]
            p = item.product
            score = float(final_scores[idx])
            results.append(
                {
                    "productId": p.productId,
                    "cropName": p.cropName,
                    "category": p.category,
                    "farmerName": item.farmerName,
                    "state": p.state,
                    "district": p.district,
                    "quantityQuintals": p.quantityQuintals,
                    "pricePerUnitQuintal": p.pricePerUnitQuintal,
                    "qualityGrade": p.qualityGrade,
                    "matchScore": score,
                    "confidence": round(float(np.clip(0.58 + 0.35 * r["has_explicit_prefs"], 0.55, 0.96)), 2),
                    "predictedConversionProb": round(float(ml_probs[idx]), 4),
                    "tier": self._classify_tier(score),
                    "estimatedDistanceKm": round(float(item.geo.distanceKm), 1),
                    "compatibilityBreakdown": {
                        "cropScore": round(float((0.6 * r["category_match"] + 0.4 * r["crop_keyword_sim"]) * 100), 1),
                        "priceScore": round(float(r["price_fit"] * 100), 1),
                        "quantityScore": round(float(r["quantity_fit"] * 100), 1),
                        "qualityScore": round(float(r["quality_fit"] * 100), 1),
                        "locationScore": round(float(r["location_score"] * 100), 1),
                        "reliabilityScore": round(float(r["buyer_reliability"] * 100), 1),
                    },
                    "matchReasons": reasons_list[idx],
                }
            )

        results.sort(key=lambda x: x["matchScore"], reverse=True)
        return {
            "modelVersion": self.metadata.get("modelVersion", "v5.0-gbrt"),
            "scoringMode": "hybrid_ml",
            "totalCandidates": len(product_items),
            "matches": results[:top_k],
        }


scorer_instance = BuyerMatchScorer()
