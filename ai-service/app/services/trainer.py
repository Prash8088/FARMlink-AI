from datetime import datetime, timezone
import json
from typing import List, Dict, Any
import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.metrics import accuracy_score, roc_auc_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from app.config import MODEL_PATH, METADATA_PATH
from app.schemas.matching import TrainingExampleInput
from app.services.feature_builder import FEATURE_COLUMNS, build_feature_dataframe


def generate_calibrated_training_data(n_samples: int = 800, seed: int = 42) -> tuple[pd.DataFrame, np.ndarray]:
    """
    Generates domain-calibrated agricultural trade interaction samples representing
    conversion likelihoods across category fit, crop match, price margin, quantity range,
    road distance decay, quality grade, and buyer reliability.
    """
    rng = np.random.default_rng(seed)

    category_match = rng.choice([0.0, 0.45, 1.0], size=n_samples, p=[0.30, 0.20, 0.50])
    crop_keyword_sim = np.where(
        category_match == 1.0,
        rng.uniform(0.45, 1.0, size=n_samples),
        rng.uniform(0.0, 0.5, size=n_samples),
    )
    price_fit = rng.uniform(0.05, 1.0, size=n_samples)
    quantity_fit = rng.uniform(0.15, 1.0, size=n_samples)
    quality_fit = rng.choice([0.35, 0.75, 0.90, 1.0], size=n_samples, p=[0.15, 0.25, 0.30, 0.30])
    location_score = rng.uniform(0.08, 1.0, size=n_samples)
    buyer_reliability = rng.uniform(0.30, 1.0, size=n_samples)
    category_affinity = np.where(
        category_match == 1.0,
        rng.uniform(0.25, 1.0, size=n_samples),
        rng.uniform(0.0, 0.35, size=n_samples),
    )
    has_explicit_prefs = rng.choice([0.0, 1.0], size=n_samples, p=[0.2, 0.8])
    is_actively_sourcing = rng.choice([0.0, 1.0], size=n_samples, p=[0.08, 0.92])
    is_verified_buyer = rng.choice([0.0, 1.0], size=n_samples, p=[0.2, 0.8])

    # Latent trade conversion utility (non-linear trade reality)
    logit = (
        -3.35
        + 2.15 * category_match
        + 1.35 * crop_keyword_sim
        + 1.75 * price_fit
        + 1.25 * quantity_fit
        + 0.75 * quality_fit
        + 1.20 * location_score
        + 0.90 * buyer_reliability
        + 0.60 * category_affinity
        + 0.45 * is_verified_buyer
        - 2.20 * (1.0 - is_actively_sourcing)
        - 1.30 * ((price_fit < 0.2).astype(float))
        - 0.95 * ((category_match == 0.0).astype(float))
        + rng.normal(0.0, 0.35, size=n_samples)
    )
    prob = 1.0 / (1.0 + np.exp(-logit))
    labels = (prob >= 0.55).astype(int)

    df = pd.DataFrame(
        {
            "category_match": category_match,
            "crop_keyword_sim": crop_keyword_sim,
            "price_fit": price_fit,
            "quantity_fit": quantity_fit,
            "quality_fit": quality_fit,
            "location_score": location_score,
            "buyer_reliability": buyer_reliability,
            "category_affinity": category_affinity,
            "has_explicit_prefs": has_explicit_prefs,
            "is_actively_sourcing": is_actively_sourcing,
            "is_verified_buyer": is_verified_buyer,
        },
        columns=FEATURE_COLUMNS,
    )
    return df, labels


def train_and_persist_model(
    live_interactions: List[TrainingExampleInput] | None = None,
) -> Dict[str, Any]:
    base_df, base_y = generate_calibrated_training_data(n_samples=900, seed=42)

    live_count = 0
    if live_interactions and len(live_interactions) > 0:
        pairs = [(item.product, item.buyer) for item in live_interactions]
        live_df, _ = build_feature_dataframe(pairs)
        live_y = np.array([item.label for item in live_interactions], dtype=int)
        live_count = len(live_interactions)

        # Upweight real platform interactions relative to baseline calibration set
        repeat_factor = 3
        X_df = pd.concat([base_df] + [live_df] * repeat_factor, ignore_index=True)
        y = np.concatenate([base_y] + [live_y] * repeat_factor)
    else:
        X_df = base_df
        y = base_y

    X_train, X_val, y_train, y_val = train_test_split(
        X_df, y, test_size=0.2, random_state=42, stratify=y
    )

    pipeline = Pipeline(
        [
            ("scaler", StandardScaler()),
            (
                "classifier",
                GradientBoostingClassifier(
                    n_estimators=120,
                    learning_rate=0.07,
                    max_depth=3,
                    random_state=42,
                ),
            ),
        ]
    )

    pipeline.fit(X_train, y_train)

    val_preds = pipeline.predict(X_val)
    val_probs = pipeline.predict_proba(X_val)[:, 1]
    acc = float(accuracy_score(y_val, val_preds))
    auc = float(roc_auc_score(y_val, val_probs)) if len(np.unique(y_val)) > 1 else 1.0

    clf = pipeline.named_steps["classifier"]
    importances = {
        col: round(float(imp), 4)
        for col, imp in zip(FEATURE_COLUMNS, clf.feature_importances_)
    }

    metadata = {
        "modelVersion": "v5.0-gbrt",
        "algorithm": "GradientBoostingClassifier",
        "trainedAt": datetime.now(timezone.utc).isoformat(),
        "totalSamples": int(len(X_df)),
        "liveInteractionSamples": live_count,
        "validationAccuracy": round(acc, 4),
        "validationRocAuc": round(auc, 4),
        "featureImportances": importances,
    }

    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(pipeline, MODEL_PATH)
    METADATA_PATH.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    return metadata
