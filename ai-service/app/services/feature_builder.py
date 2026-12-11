import math
import re
from typing import Dict, List, Tuple, Any
import numpy as np
import pandas as pd

from app.schemas.matching import ProductInput, BuyerCandidateInput

# Normalize informal V1/V2 free-text category names into canonical PRODUCT_CATEGORIES
CATEGORY_ALIASES = {
    "grains": "grains & cereals",
    "cereals": "grains & cereals",
    "grains & cereals": "grains & cereals",
    "wheat": "grains & cereals",
    "rice": "grains & cereals",
    "pulses": "pulses & lentils",
    "lentils": "pulses & lentils",
    "pulses & lentils": "pulses & lentils",
    "oilseeds": "oilseeds",
    "vegetables": "fresh vegetables",
    "fresh vegetables": "fresh vegetables",
    "fruits": "horticulture & fruits",
    "horticulture": "horticulture & fruits",
    "horticulture & fruits": "horticulture & fruits",
    "spices": "spices & condiments",
    "condiments": "spices & condiments",
    "spices & condiments": "spices & condiments",
    "cash crops": "cash crops",
    "cotton": "cash crops",
    "sugarcane": "cash crops",
    "other": "other",
}

GRADE_RANK = {
    "grade a (premium)": 3,
    "grade b (standard)": 2,
    "grade c (fair/processing)": 1,
}

FEATURE_COLUMNS = [
    "category_match",
    "crop_keyword_sim",
    "price_fit",
    "quantity_fit",
    "quality_fit",
    "location_score",
    "buyer_reliability",
    "category_affinity",
    "has_explicit_prefs",
    "is_actively_sourcing",
    "is_verified_buyer",
]


def normalize_category(raw: str) -> str:
    cleaned = (raw or "").strip().lower()
    if cleaned in CATEGORY_ALIASES:
        return CATEGORY_ALIASES[cleaned]
    for alias, canonical in CATEGORY_ALIASES.items():
        if alias in cleaned or cleaned in alias:
            return canonical
    return cleaned


def tokenize(text: str) -> set:
    return set(re.findall(r"[a-z0-9]+", (text or "").lower()))


def compute_crop_similarity(crop_name: str, preferred_crops: List[str], category_matched: float) -> float:
    if not preferred_crops:
        return 0.72 if category_matched >= 0.99 else 0.35

    crop_lower = (crop_name or "").strip().lower()
    crop_tokens = tokenize(crop_lower)
    best_sim = 0.0

    for pref in preferred_crops:
        pref_lower = (pref or "").strip().lower()
        if not pref_lower:
            continue
        if pref_lower == crop_lower or pref_lower in crop_lower or crop_lower in pref_lower:
            return 1.0
        pref_tokens = tokenize(pref_lower)
        if crop_tokens and pref_tokens:
            union_len = len(crop_tokens | pref_tokens)
            jaccard = len(crop_tokens & pref_tokens) / union_len if union_len else 0.0
            best_sim = max(best_sim, jaccard)

    if best_sim == 0.0 and category_matched >= 0.99:
        return 0.55
    return round(float(best_sim), 4)


def compute_price_fit(product_price: float, max_price: float | None, avg_ratio: float) -> float:
    if max_price is None or max_price <= 0:
        # Neutral baseline adjusted modestly if buyer historically agrees near asking price
        return float(np.clip(0.65 + (avg_ratio - 0.9) * 0.25, 0.45, 0.85))

    if product_price <= max_price:
        # Reward comfortable margin under buyer ceiling
        headroom = (max_price - product_price) / max(max_price, 1.0)
        return float(np.clip(0.88 + 0.12 * min(headroom * 2.0, 1.0), 0.88, 1.0))

    over_ratio = (product_price - max_price) / max(max_price, 1.0)
    if over_ratio <= 0.35:
        # Within negotiable band (+35%)
        return float(np.clip(0.82 * (1.0 - (over_ratio / 0.35)), 0.12, 0.82))
    return 0.05


def compute_quantity_fit(qty: float, min_qty: float | None, max_qty: float | None) -> float:
    if (min_qty is None or min_qty <= 0) and (max_qty is None or max_qty <= 0):
        return 0.72  # Buyer has not constrained lot size

    low = min_qty if (min_qty is not None and min_qty > 0) else 0.0
    high = max_qty if (max_qty is not None and max_qty > 0) else float("inf")

    if low <= qty <= high:
        return 1.0

    if qty < low:
        ratio = qty / max(low, 0.01)
        return float(np.clip(0.15 + 0.75 * ratio, 0.1, 0.9))

    # qty > high (partial lot fulfillment or bulk overage)
    over_ratio = (qty - high) / max(high, 0.01)
    if over_ratio <= 0.5:
        return float(np.clip(0.88 - over_ratio * 0.6, 0.45, 0.88))
    return float(np.clip(0.45 * math.exp(-(over_ratio - 0.5)), 0.15, 0.45))


def compute_quality_fit(product_grade: str, preferred_grades: List[str]) -> float:
    if not preferred_grades:
        # Grade A slightly preferred by default wholesale buyers
        rank = GRADE_RANK.get((product_grade or "").strip().lower(), 2)
        return {3: 0.95, 2: 0.8, 1: 0.65}.get(rank, 0.75)

    prod_norm = (product_grade or "").strip().lower()
    pref_norms = [g.strip().lower() for g in preferred_grades if g and g.strip()]
    if prod_norm in pref_norms:
        return 1.0

    prod_rank = GRADE_RANK.get(prod_norm, 2)
    min_pref_rank = min((GRADE_RANK.get(g, 2) for g in pref_norms), default=2)
    if prod_rank >= min_pref_rank:
        return 0.9
    return 0.35


def compute_location_score(
    product: ProductInput, buyer: BuyerCandidateInput
) -> float:
    distance_km = max(float(buyer.geo.distanceKm), 0.0)
    max_dist = buyer.preferences.maxDistanceKm
    scale = float(max_dist) * 0.85 if (max_dist and max_dist > 0) else 650.0
    base_decay = math.exp(-distance_km / max(scale, 100.0))

    if max_dist and max_dist > 0 and distance_km > max_dist:
        # Beyond explicit radius threshold: steeper penalty
        over = (distance_km - max_dist) / max(max_dist, 1.0)
        base_decay *= math.exp(-over * 1.2)

    bonus = 0.0
    if buyer.geo.sameDistrict:
        bonus += 0.18
    elif buyer.geo.sameState:
        bonus += 0.10

    prod_state = (product.state or "").strip().lower()
    prod_district = (product.district or "").strip().lower()
    pref_states = [s.strip().lower() for s in buyer.preferences.preferredStates if s]
    pref_districts = [d.strip().lower() for d in buyer.preferences.preferredDistricts if d]

    if prod_district and prod_district in pref_districts:
        bonus += 0.15
    elif prod_state and prod_state in pref_states:
        bonus += 0.10

    return float(np.clip(base_decay + bonus, 0.05, 1.0))


def build_feature_row(
    product: ProductInput, buyer: BuyerCandidateInput
) -> Tuple[Dict[str, float], List[str]]:
    prefs = buyer.preferences
    hist = buyer.history

    prod_cat = normalize_category(product.category)
    pref_cats = [normalize_category(c) for c in prefs.preferredCategories if c and c.strip()]

    has_explicit_prefs = 1.0 if (
        pref_cats
        or prefs.preferredCrops
        or prefs.minQuantityQuintals
        or prefs.maxQuantityQuintals
        or prefs.maxPricePerQuintal
        or prefs.preferredStates
    ) else 0.0

    if not pref_cats:
        category_match = 0.45
    elif prod_cat in pref_cats:
        category_match = 1.0
    else:
        category_match = 0.0

    crop_sim = compute_crop_similarity(product.cropName, prefs.preferredCrops, category_match)
    price_fit = compute_price_fit(product.pricePerUnitQuintal, prefs.maxPricePerQuintal, hist.avgAgreedPriceRatio)
    quantity_fit = compute_quantity_fit(product.quantityQuintals, prefs.minQuantityQuintals, prefs.maxQuantityQuintals)
    quality_fit = compute_quality_fit(product.qualityGrade, prefs.preferredGrades)
    location_score = compute_location_score(product, buyer)

    # Reliability score with Laplace smoothing so new verified buyers aren't crushed to 0
    total_orders = max(hist.totalOrders, 0)
    successful = max(hist.completedOrders + hist.acceptedOrders * 0.75, 0.0)
    reliability = (successful + 1.8) / (total_orders + 2.6)
    if buyer.isVerified:
        reliability = min(1.0, reliability + 0.08)

    category_affinity = min(1.0, max(hist.categoryOrdersCount, 0) / 3.0)
    if category_match == 1.0:
        category_affinity = max(category_affinity, 0.35)

    features = {
        "category_match": round(float(category_match), 4),
        "crop_keyword_sim": round(float(crop_sim), 4),
        "price_fit": round(float(price_fit), 4),
        "quantity_fit": round(float(quantity_fit), 4),
        "quality_fit": round(float(quality_fit), 4),
        "location_score": round(float(location_score), 4),
        "buyer_reliability": round(float(reliability), 4),
        "category_affinity": round(float(category_affinity), 4),
        "has_explicit_prefs": float(has_explicit_prefs),
        "is_actively_sourcing": 1.0 if prefs.isActivelySourcing else 0.0,
        "is_verified_buyer": 1.0 if buyer.isVerified else 0.0,
    }

    reasons: List[str] = []
    if category_match >= 0.99:
        reasons.append(f"Actively sources {product.category}")
    if crop_sim >= 0.85 and prefs.preferredCrops:
        reasons.append(f"Target crop match for {product.cropName}")
    if prefs.maxPricePerQuintal and product.pricePerUnitQuintal <= prefs.maxPricePerQuintal:
        reasons.append(
            f"Asking ₹{int(round(product.pricePerUnitQuintal))}/qtl fits buyer ceiling (₹{int(round(prefs.maxPricePerQuintal))}/qtl)"
        )
    elif price_fit >= 0.55 and prefs.maxPricePerQuintal:
        reasons.append("Asking price sits within negotiable range of buyer budget")

    if quantity_fit >= 0.95 and (prefs.minQuantityQuintals or prefs.maxQuantityQuintals):
        reasons.append(f"Lot size ({product.quantityQuintals:g} qtl) fits buyer order capacity")

    if buyer.geo.sameDistrict:
        reasons.append(f"Same-district hub ({buyer.district}) reduces haulage time & cost")
    elif buyer.geo.sameState:
        reasons.append(f"Intra-state corridor in {buyer.state} ({buyer.geo.distanceKm:.0f} km)")
    elif location_score >= 0.6:
        reasons.append(f"Strong regional reach ({buyer.geo.distanceKm:.0f} km est. haul)")

    if total_orders > 0 and hist.completedOrders > 0:
        pct = int(round((hist.completedOrders / total_orders) * 100))
        reasons.append(f"Proven buyer track record ({hist.completedOrders}/{total_orders} orders completed, {pct}%)")
    elif buyer.isVerified:
        reasons.append("Verified commercial buyer profile")

    if not reasons:
        reasons.append("Compatible regional buyer open to marketplace listings")

    return features, reasons


def build_feature_dataframe(
    pairs: List[Tuple[ProductInput, BuyerCandidateInput]]
) -> Tuple[pd.DataFrame, List[List[str]]]:
    rows: List[Dict[str, float]] = []
    all_reasons: List[List[str]] = []
    for product, buyer in pairs:
        feat, reasons = build_feature_row(product, buyer)
        rows.append(feat)
        all_reasons.append(reasons)

    df = pd.DataFrame(rows, columns=FEATURE_COLUMNS)
    return df, all_reasons
