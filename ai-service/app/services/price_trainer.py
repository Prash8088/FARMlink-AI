"""
FARMlink AI V6.1 - Leakage-Free Crop Price Prediction Training & Evaluation Pipeline
Trains and benchmarks baseline + ML regression & directional trend models on actual
Karnataka AGMARKNET Parquet data (daily microstructure + weekly lags + cross-market
spatial features) using strict chronological non-overlapping splits.
"""

from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import (
    GradientBoostingRegressor,
    HistGradientBoostingClassifier,
    HistGradientBoostingRegressor,
    RandomForestRegressor,
)
from sklearn.linear_model import Ridge
from sklearn.metrics import (
    accuracy_score,
    f1_score,
    mean_absolute_error,
    precision_score,
    r2_score,
    recall_score,
    root_mean_squared_error,
)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, OrdinalEncoder, StandardScaler

from app.config import (
    DATA_PROCESSED_DIR,
    PRICE_METADATA_PATH,
    PRICE_MODELS_DIR,
    PRICE_MODEL_PATH,
)
from app.services.price_features import (
    CATEGORICAL_FEATURE_COLUMNS,
    NUMERIC_FEATURE_COLUMNS,
    build_feature_dataframe,
)

SUPPORTED_CROPS = ["Onion", "Potato", "Tomato"]
MODEL_VERSION = "v6.1-percrop-histgbr-spatial"


def compute_smape(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    y_t = np.asarray(y_true, dtype=float)
    y_p = np.asarray(y_pred, dtype=float)
    den = (np.abs(y_t) + np.abs(y_p)) / 2.0
    safe_den = np.where(den == 0, 1.0, den)
    return float(np.mean(np.abs(y_t - y_p) / safe_den) * 100.0)


def compute_mape(y_true: np.ndarray, y_pred: np.ndarray) -> float | None:
    y_t = np.asarray(y_true, dtype=float)
    y_p = np.asarray(y_pred, dtype=float)
    mask = y_t > 0
    if not np.any(mask):
        return None
    return float(np.mean(np.abs(y_t[mask] - y_p[mask]) / y_t[mask]) * 100.0)


def compute_metrics(y_true: Any, y_pred: Any) -> dict[str, Any]:
    y_t = np.asarray(y_true, dtype=float)
    y_p = np.asarray(y_pred, dtype=float)
    if len(y_t) == 0:
        return {"count": 0, "mae": None, "rmse": None, "r2": None, "mape": None, "smape": None}
    mape_val = compute_mape(y_t, y_p)
    r2_val = float(r2_score(y_t, y_p)) if len(y_t) >= 2 and np.var(y_t) > 0 else None
    return {
        "count": int(len(y_t)),
        "mae": round(float(mean_absolute_error(y_t, y_p)), 2),
        "rmse": round(float(root_mean_squared_error(y_t, y_p)), 2),
        "r2": round(r2_val, 4) if r2_val is not None else None,
        "mape": round(mape_val, 2) if mape_val is not None else None,
        "smape": round(compute_smape(y_t, y_p), 2),
    }


def compute_directional_metrics(
    y_true_price: Any,
    curr_price: Any,
    bin_probs: Any,
    bin_threshold: float,
    trend_preds_3cls: Any,
) -> dict[str, Any]:
    y_t = np.asarray(y_true_price, dtype=float)
    c_p = np.asarray(curr_price, dtype=float)
    probs = np.asarray(bin_probs, dtype=float)
    p3 = np.asarray(trend_preds_3cls, dtype=int)

    true_pct = (y_t - c_p) / np.where(c_p == 0, 1.0, c_p)
    y_bin = (true_pct > 0).astype(int)
    pred_bin_tuned = (probs >= bin_threshold).astype(int)
    pred_bin_default = (probs >= 0.50).astype(int)
    y_3cls = np.where(true_pct >= 0.02, 1, np.where(true_pct <= -0.02, -1, 0))

    return {
        "binaryRiseDefault050": {
            "accuracy": round(float(accuracy_score(y_bin, pred_bin_default)), 4),
            "precision": round(float(precision_score(y_bin, pred_bin_default, zero_division=0)), 4),
            "recall": round(float(recall_score(y_bin, pred_bin_default, zero_division=0)), 4),
            "f1": round(float(f1_score(y_bin, pred_bin_default, zero_division=0)), 4),
        },
        "binaryRiseF1Tuned": {
            "threshold": round(float(bin_threshold), 3),
            "accuracy": round(float(accuracy_score(y_bin, pred_bin_tuned)), 4),
            "precision": round(float(precision_score(y_bin, pred_bin_tuned, zero_division=0)), 4),
            "recall": round(float(recall_score(y_bin, pred_bin_tuned, zero_division=0)), 4),
            "f1": round(float(f1_score(y_bin, pred_bin_tuned, zero_division=0)), 4),
        },
        "threeClassTrend": {
            "accuracy": round(float(accuracy_score(y_3cls, p3)), 4),
            "macroPrecision": round(float(precision_score(y_3cls, p3, average="macro", zero_division=0)), 4),
            "macroRecall": round(float(recall_score(y_3cls, p3, average="macro", zero_division=0)), 4),
            "macroF1": round(float(f1_score(y_3cls, p3, average="macro", zero_division=0)), 4),
            "weightedF1": round(float(f1_score(y_3cls, p3, average="weighted", zero_division=0)), 4),
        },
    }


def classify_gap_bucket(days: int) -> str:
    if days <= 7:
        return "1-7 days"
    if days <= 14:
        return "8-14 days"
    if days <= 21:
        return "15-21 days"
    return ">21 days"


def strict_chronological_split(
    df: pd.DataFrame,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame, pd.Timestamp, pd.Timestamp]:
    """
    Create strict non-overlapping chronological splits (earliest 70% train, next 15% val, latest 15% test).
    Boundary exclusion guarantees zero target_date overlap across splits.
    """
    q70 = df["Week_Start"].quantile(0.70)
    q85 = df["Week_Start"].quantile(0.85)

    train = df[df["target_date"] <= q70].copy()
    val = df[(df["Week_Start"] > q70) & (df["target_date"] <= q85)].copy()
    test = df[df["Week_Start"] > q85].copy()
    return train, val, test, q70, q85


def _build_crop_preprocessor() -> tuple[ColumnTransformer, list[str], list[int]]:
    cat_cols = ["Market", "District"]
    cols = NUMERIC_FEATURE_COLUMNS + cat_cols
    pre = ColumnTransformer(
        [
            ("num", "passthrough", NUMERIC_FEATURE_COLUMNS),
            ("cat", OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1), cat_cols),
        ]
    )
    cat_indices = list(range(len(NUMERIC_FEATURE_COLUMNS), len(cols)))
    return pre, cols, cat_indices


def _build_multi_step_frame(
    weekly_df: pd.DataFrame,
    step: int,
    cleaned_df: pd.DataFrame | None = None,
) -> pd.DataFrame:
    groups = []
    for (_, _), grp in weekly_df.groupby(["Commodity", "Market"], sort=False):
        grp = grp.sort_values("Week_Start").reset_index(drop=True).copy()
        grp["target_price"] = grp["Weekly_Modal_Price"].shift(-step)
        grp["target_date"] = grp["Week_Start"].shift(-step)
        grp["target_gap_days"] = (grp["target_date"] - grp["Week_Start"]).dt.days
        grp = grp.dropna(subset=["target_price", "target_date", "target_gap_days"]).copy()
        grp = grp[grp["target_gap_days"] > 0].copy()
        groups.append(grp)

    raw_step = pd.concat(groups, ignore_index=True)
    featured = build_feature_dataframe(raw_step, cleaned_daily_df=cleaned_df)
    featured = featured.dropna(subset=["lag_1", "lag_2", "lag_4", "lag_8", "rolling_mean_8_prev"]).copy()
    return featured


def _train_per_crop_quantile_bundle(
    train_df: pd.DataFrame,
    val_df: pd.DataFrame,
    test_df: pd.DataFrame,
    train_max_gap: int = 21,
    train_directional: bool = True,
    max_iter_point: int = 280,
    max_iter_quant: int = 200,
) -> dict[str, Any]:
    """
    Train specialized per-crop HistGradientBoostingRegressor point (L1 / median) and
    lower/upper quantile (0.10 / 0.90) models with recency weighting & conformal bounds,
    plus calibrated directional binary/3-class trend classifiers.
    """
    crop_models: dict[str, Any] = {}
    val_preds_all = pd.Series(index=val_df.index, dtype=float)
    test_preds_all = pd.Series(index=test_df.index, dtype=float)
    val_low_all = pd.Series(index=val_df.index, dtype=float)
    val_high_all = pd.Series(index=val_df.index, dtype=float)
    test_low_all = pd.Series(index=test_df.index, dtype=float)
    test_high_all = pd.Series(index=test_df.index, dtype=float)

    val_bin_probs = pd.Series(index=val_df.index, dtype=float)
    test_bin_probs = pd.Series(index=test_df.index, dtype=float)
    test_3cls_preds = pd.Series(index=test_df.index, dtype=int)

    crop_summaries: dict[str, Any] = {}

    for crop in SUPPORTED_CROPS:
        tr_c = train_df[train_df["Commodity"] == crop].copy()
        tr_c_fit = tr_c[tr_c["target_gap_days"] <= train_max_gap].copy()
        if len(tr_c_fit) < 200:
            tr_c_fit = tr_c

        va_c = val_df[val_df["Commodity"] == crop].copy()
        te_c = test_df[test_df["Commodity"] == crop].copy()

        # Exponential time-decay weights favoring recent agricultural market regimes
        years_from_end = (tr_c_fit["Week_Start"].max() - tr_c_fit["Week_Start"]).dt.days / 365.25
        sample_w = np.exp(-0.04 * years_from_end).to_numpy()

        pre, cols, cat_idx = _build_crop_preprocessor()
        X_tr = pre.fit_transform(tr_c_fit[cols])
        X_va = pre.transform(va_c[cols])
        X_te = pre.transform(te_c[cols])

        y_tr_lr = np.log(tr_c_fit["target_price"].to_numpy() / tr_c_fit["current_price"].to_numpy())

        point_model = HistGradientBoostingRegressor(
            loss="absolute_error",
            max_iter=max_iter_point,
            learning_rate=0.04,
            max_leaf_nodes=25,
            min_samples_leaf=35,
            l2_regularization=2.0,
            categorical_features=cat_idx,
            random_state=42,
        )
        low_model = HistGradientBoostingRegressor(
            loss="quantile",
            quantile=0.10,
            max_iter=max_iter_quant,
            learning_rate=0.04,
            max_leaf_nodes=25,
            min_samples_leaf=40,
            l2_regularization=2.0,
            categorical_features=cat_idx,
            random_state=42,
        )
        high_model = HistGradientBoostingRegressor(
            loss="quantile",
            quantile=0.90,
            max_iter=max_iter_quant,
            learning_rate=0.04,
            max_leaf_nodes=25,
            min_samples_leaf=40,
            l2_regularization=2.0,
            categorical_features=cat_idx,
            random_state=42,
        )

        point_model.fit(X_tr, y_tr_lr, sample_weight=sample_w)
        low_model.fit(X_tr, y_tr_lr, sample_weight=sample_w)
        high_model.fit(X_tr, y_tr_lr, sample_weight=sample_w)
        print(f"    [PerCrop] {crop}: fitted point + Q10/Q90 regressors", flush=True)

        dir_binary_clf = None
        dir_trend_clf = None
        best_thr = 0.50
        p_te_bin = np.full(len(te_c), 0.5, dtype=float)
        p_te_3 = np.zeros(len(te_c), dtype=int)

        if train_directional:
            y_tr_pct = (tr_c_fit["target_price"] - tr_c_fit["current_price"]) / tr_c_fit["current_price"]
            dir_binary_clf = HistGradientBoostingClassifier(
                max_iter=180,
                learning_rate=0.04,
                max_leaf_nodes=25,
                min_samples_leaf=35,
                early_stopping=True,
                n_iter_no_change=20,
                categorical_features=cat_idx,
                random_state=42,
            )
            dir_binary_clf.fit(X_tr, (y_tr_pct > 0).astype(int), sample_weight=sample_w)

            y_tr_3 = np.where(y_tr_pct >= 0.02, 1, np.where(y_tr_pct <= -0.02, -1, 0))
            dir_trend_clf = HistGradientBoostingClassifier(
                max_iter=160,
                learning_rate=0.04,
                max_leaf_nodes=25,
                min_samples_leaf=35,
                early_stopping=True,
                n_iter_no_change=20,
                class_weight="balanced",
                categorical_features=cat_idx,
                random_state=42,
            )
            dir_trend_clf.fit(X_tr, y_tr_3, sample_weight=sample_w)

            p_va_bin = dir_binary_clf.predict_proba(X_va)[:, 1]
            p_te_bin = dir_binary_clf.predict_proba(X_te)[:, 1]
            p_te_3 = dir_trend_clf.predict(X_te)

            y_va_bin = ((va_c["target_price"] - va_c["current_price"]) > 0).astype(int).to_numpy()
            best_thr, best_f1 = 0.50, -1.0
            for thr in np.linspace(0.32, 0.58, 27):
                sc = f1_score(y_va_bin, (p_va_bin >= thr).astype(int), zero_division=0)
                if sc > best_f1:
                    best_f1 = sc
                    best_thr = float(thr)

            val_bin_probs.loc[va_c.index] = p_va_bin
            test_bin_probs.loc[te_c.index] = p_te_bin
            test_3cls_preds.loc[te_c.index] = p_te_3
            print(f"    [PerCrop] {crop}: fitted directional classifiers", flush=True)

        def _predict_bundle(X_mat: np.ndarray, curr_prices: np.ndarray, pad: float = 0.0):
            lr_mid = np.clip(point_model.predict(X_mat), -1.5, 1.5)
            lr_lo = np.minimum(np.clip(low_model.predict(X_mat), -1.5, 1.5), lr_mid)
            lr_hi = np.maximum(np.clip(high_model.predict(X_mat), -1.5, 1.5), lr_mid)
            mid = curr_prices * np.exp(lr_mid)
            lo = curr_prices * np.exp(lr_lo - pad)
            hi = curr_prices * np.exp(lr_hi + pad)
            return mid, lo, hi

        va_mid, _, _ = _predict_bundle(X_va, va_c["current_price"].to_numpy(), pad=0.0)
        lr_va_lo = np.minimum(np.clip(low_model.predict(X_va), -1.5, 1.5), np.clip(point_model.predict(X_va), -1.5, 1.5))
        lr_va_hi = np.maximum(np.clip(high_model.predict(X_va), -1.5, 1.5), np.clip(point_model.predict(X_va), -1.5, 1.5))
        y_va_lr = np.log(va_c["target_price"].to_numpy() / va_c["current_price"].to_numpy())
        nonconf = np.maximum(lr_va_lo - y_va_lr, y_va_lr - lr_va_hi)
        n_va = len(nonconf)
        conformal_q = min(1.0, float(np.ceil((n_va + 1) * 0.80) / n_va)) if n_va > 0 else 0.80
        conformal_pad = max(0.0, float(np.quantile(nonconf, conformal_q))) if n_va > 0 else 0.05

        _, va_lo, va_hi = _predict_bundle(X_va, va_c["current_price"].to_numpy(), pad=conformal_pad)
        te_mid, te_lo, te_hi = _predict_bundle(X_te, te_c["current_price"].to_numpy(), pad=conformal_pad)

        val_preds_all.loc[va_c.index] = va_mid
        val_low_all.loc[va_c.index] = va_lo
        val_high_all.loc[va_c.index] = va_hi
        test_preds_all.loc[te_c.index] = te_mid
        test_low_all.loc[te_c.index] = te_lo
        test_high_all.loc[te_c.index] = te_hi

        va_cov = float(((va_c["target_price"] >= va_lo) & (va_c["target_price"] <= va_hi)).mean() * 100.0)
        te_cov = float(((te_c["target_price"] >= te_lo) & (te_c["target_price"] <= te_hi)).mean() * 100.0)

        crop_models[crop] = {
            "preprocessor": pre,
            "feature_columns": cols,
            "point_model": point_model,
            "low_model": low_model,
            "high_model": high_model,
            "conformal_log_pad": round(conformal_pad, 6),
            **({"dir_binary_clf": dir_binary_clf, "dir_trend_clf": dir_trend_clf, "dir_binary_threshold": round(best_thr, 4)} if train_directional else {}),
        }

        naive_val_m = compute_metrics(va_c["target_price"], va_c["current_price"])
        naive_test_m = compute_metrics(te_c["target_price"], te_c["current_price"])
        model_val_m = compute_metrics(va_c["target_price"], va_mid)
        model_test_m = compute_metrics(te_c["target_price"], te_mid)
        dir_crop_metrics = (
            compute_directional_metrics(
                te_c["target_price"], te_c["current_price"], p_te_bin, best_thr, p_te_3
            )
            if train_directional
            else {}
        )

        crop_summaries[crop] = {
            "trainSamples": int(len(tr_c_fit)),
            "valSamples": int(len(va_c)),
            "testSamples": int(len(te_c)),
            "conformalLogPad": round(conformal_pad, 5),
            "valIntervalCoveragePct": round(va_cov, 2),
            "testIntervalCoveragePct": round(te_cov, 2),
            "valMetrics": model_val_m,
            "testMetrics": model_test_m,
            "naiveBaselineVal": naive_val_m,
            "naiveBaselineTest": naive_test_m,
            "directionalMetricsTest": dir_crop_metrics,
            "beatsNaiveTestRmse": (
                model_test_m["rmse"] is not None
                and naive_test_m["rmse"] is not None
                and model_test_m["rmse"] < naive_test_m["rmse"]
            ),
        }

    overall_dir_test = {}
    if train_directional:
        y_va_all_bin = ((val_df["target_price"] - val_df["current_price"]) > 0).astype(int).to_numpy()
        g_best_thr, g_best_f1 = 0.50, -1.0
        for thr in np.linspace(0.32, 0.58, 27):
            sc = f1_score(y_va_all_bin, (val_bin_probs.to_numpy() >= thr).astype(int), zero_division=0)
            if sc > g_best_f1:
                g_best_f1 = sc
                g_best_thr = float(thr)

        overall_dir_test = compute_directional_metrics(
            test_df["target_price"],
            test_df["current_price"],
            test_bin_probs,
            g_best_thr,
            test_3cls_preds,
        )

    return {
        "crop_models": crop_models,
        "val_preds": val_preds_all,
        "val_low": val_low_all,
        "val_high": val_high_all,
        "test_preds": test_preds_all,
        "test_low": test_low_all,
        "test_high": test_high_all,
        "crop_summaries": crop_summaries,
        "overall_dir_test": overall_dir_test,
    }


def train_and_evaluate_price_models() -> dict[str, Any]:
    t_start = time.time()
    features_file = DATA_PROCESSED_DIR / "forecasting_features.parquet"
    weekly_file = DATA_PROCESSED_DIR / "weekly_market_prices.parquet"
    cleaned_file = DATA_PROCESSED_DIR / "cleaned_market_prices.parquet"

    for fpath in (features_file, weekly_file, cleaned_file):
        if not fpath.exists():
            raise FileNotFoundError(f"Required dataset file missing: {fpath}")

    raw_features = pd.read_parquet(features_file)
    weekly_df = pd.read_parquet(weekly_file)
    cleaned_df = pd.read_parquet(cleaned_file)

    weekly_df["Week_Start"] = pd.to_datetime(weekly_df["Week_Start"])
    cleaned_df["Arrival_Date"] = pd.to_datetime(cleaned_df["Arrival_Date"])

    df = build_feature_dataframe(raw_features, cleaned_daily_df=cleaned_df)
    train_df, val_df, test_df, q70, q85 = strict_chronological_split(df)
    print(f"[Train Pipeline] Features built in {time.time() - t_start:.1f}s -> train={len(train_df):,}, val={len(val_df):,}, test={len(test_df):,}", flush=True)

    # 1. Benchmark All Candidates on Step-1 Next Observation
    benchmark_rows: list[dict[str, Any]] = []

    def _record_bench(model_name: str, split: str, y_true: Any, y_pred: Any, train_secs: float = 0.0):
        m = compute_metrics(y_true, y_pred)
        benchmark_rows.append({"model": model_name, "split": split, "train_seconds": round(train_secs, 2), **m})

    _record_bench("Naive_LastObs", "val", val_df["target_price"], val_df["current_price"])
    _record_bench("Naive_LastObs", "test", test_df["target_price"], test_df["current_price"])
    _record_bench("Naive_Seasonal52w", "val", val_df["target_price"], val_df["seasonal_lag_52"])
    _record_bench("Naive_Seasonal52w", "test", test_df["target_price"], test_df["seasonal_lag_52"])

    X_cols_global = NUMERIC_FEATURE_COLUMNS + CATEGORICAL_FEATURE_COLUMNS
    pre_onehot = ColumnTransformer(
        [
            ("num", "passthrough", NUMERIC_FEATURE_COLUMNS),
            ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), CATEGORICAL_FEATURE_COLUMNS),
        ]
    )
    train_fit_global = train_df[train_df["target_gap_days"] <= 21]
    X_tr_oh = pre_onehot.fit_transform(train_fit_global[X_cols_global])
    X_va_oh = pre_onehot.transform(val_df[X_cols_global])
    X_te_oh = pre_onehot.transform(test_df[X_cols_global])

    y_tr_lr = np.log(train_fit_global["target_price"].to_numpy() / train_fit_global["current_price"].to_numpy())

    global_candidates = [
        ("Ridge_LogRatio", Pipeline([("scaler", StandardScaler()), ("reg", Ridge(alpha=100.0))])),
        ("RandomForest_LogRatio", RandomForestRegressor(n_estimators=80, max_depth=12, max_features="sqrt", min_samples_leaf=25, n_jobs=2, random_state=42)),
        ("GradientBoosting_LogRatio", GradientBoostingRegressor(n_estimators=80, learning_rate=0.06, max_depth=3, max_features=0.5, min_samples_leaf=30, subsample=0.8, random_state=42)),
        ("HistGBR_Global_L2", HistGradientBoostingRegressor(loss="squared_error", max_iter=260, learning_rate=0.04, max_leaf_nodes=31, min_samples_leaf=40, l2_regularization=2.0, random_state=42)),
        ("HistGBR_Global_L1", HistGradientBoostingRegressor(loss="absolute_error", max_iter=260, learning_rate=0.04, max_leaf_nodes=31, min_samples_leaf=40, l2_regularization=2.0, random_state=42)),
    ]

    for m_name, est in global_candidates:
        t0 = time.time()
        est.fit(X_tr_oh, y_tr_lr)
        elapsed = time.time() - t0
        print(f"  [Benchmark] {m_name} finished in {elapsed:.1f}s", flush=True)
        p_va = val_df["current_price"].to_numpy() * np.exp(np.clip(est.predict(X_va_oh), -1.5, 1.5))
        p_te = test_df["current_price"].to_numpy() * np.exp(np.clip(est.predict(X_te_oh), -1.5, 1.5))
        _record_bench(m_name, "val", val_df["target_price"], p_va, elapsed)
        _record_bench(m_name, "test", test_df["target_price"], p_te, elapsed)

    # Selected Architecture: Enriched Per-Crop HistGBR (L1 + Conformal Q10/Q90 + Directional Classifiers)
    t_pc = time.time()
    step1_bundle = _train_per_crop_quantile_bundle(train_df, val_df, test_df, train_max_gap=21)
    t_pc_elapsed = time.time() - t_pc

    _record_bench("HistGBR_PerCrop_L1_Spatial (Selected)", "val", val_df["target_price"], step1_bundle["val_preds"], t_pc_elapsed)
    _record_bench("HistGBR_PerCrop_L1_Spatial (Selected)", "test", test_df["target_price"], step1_bundle["test_preds"], t_pc_elapsed)

    bench_df = pd.DataFrame(benchmark_rows)
    bench_df.to_csv(PRICE_MODELS_DIR / "model_comparison_overall.csv", index=False)

    # 2. Target-Gap Bucket Evaluation
    test_eval = test_df.copy()
    test_eval["pred_price"] = step1_bundle["test_preds"]
    test_eval["pred_low"] = step1_bundle["test_low"]
    test_eval["pred_high"] = step1_bundle["test_high"]
    test_eval["gap_bucket"] = test_eval["target_gap_days"].apply(classify_gap_bucket)

    gap_rows = []
    for bucket in ["1-7 days", "8-14 days", "15-21 days", ">21 days"]:
        sub = test_eval[test_eval["gap_bucket"] == bucket]
        if sub.empty:
            continue
        m_mod = compute_metrics(sub["target_price"], sub["pred_price"])
        m_nav = compute_metrics(sub["target_price"], sub["current_price"])
        cov = float(((sub["target_price"] >= sub["pred_low"]) & (sub["target_price"] <= sub["pred_high"])).mean() * 100.0)
        gap_rows.append({
            "gap_bucket": bucket,
            "test_count": m_mod["count"],
            "model_mae": m_mod["mae"],
            "naive_mae": m_nav["mae"],
            "model_rmse": m_mod["rmse"],
            "naive_rmse": m_nav["rmse"],
            "model_r2": m_mod["r2"],
            "naive_r2": m_nav["r2"],
            "model_smape": m_mod["smape"],
            "interval_80_coverage_pct": round(cov, 2),
        })
    pd.DataFrame(gap_rows).to_csv(PRICE_MODELS_DIR / "model_comparison_by_gap.csv", index=False)

    # 3. Crop-level comparison CSV
    crop_rows = []
    for crop, cs in step1_bundle["crop_summaries"].items():
        crop_rows.append({
            "Commodity": crop,
            "train_samples": cs["trainSamples"],
            "val_samples": cs["valSamples"],
            "test_samples": cs["testSamples"],
            "model_test_mae": cs["testMetrics"]["mae"],
            "naive_test_mae": cs["naiveBaselineTest"]["mae"],
            "model_test_rmse": cs["testMetrics"]["rmse"],
            "naive_test_rmse": cs["naiveBaselineTest"]["rmse"],
            "model_test_r2": cs["testMetrics"]["r2"],
            "naive_test_r2": cs["naiveBaselineTest"]["r2"],
            "model_test_smape": cs["testMetrics"]["smape"],
            "naive_test_smape": cs["naiveBaselineTest"]["smape"],
            "conformal_80_coverage_test_pct": cs["testIntervalCoveragePct"],
            "binary_dir_accuracy": cs["directionalMetricsTest"]["binaryRiseDefault050"]["accuracy"],
            "binary_dir_f1_tuned": cs["directionalMetricsTest"]["binaryRiseF1Tuned"]["f1"],
            "trend_3cls_accuracy": cs["directionalMetricsTest"]["threeClassTrend"]["accuracy"],
            "trend_3cls_macro_f1": cs["directionalMetricsTest"]["threeClassTrend"]["macroF1"],
        })
    pd.DataFrame(crop_rows).to_csv(PRICE_MODELS_DIR / "model_comparison_by_crop.csv", index=False)

    # 4. Per-Market Evaluation CSV + Readiness Metadata
    market_eval_rows = []
    supported_markets_meta: list[dict[str, Any]] = []
    for (crop, market), grp_full in df.groupby(["Commodity", "Market"]):
        grp_full = grp_full.sort_values("Week_Start")
        sub_te = test_eval[(test_eval["Commodity"] == crop) & (test_eval["Market"] == market)]
        m_mod = compute_metrics(sub_te["target_price"], sub_te["pred_price"]) if len(sub_te) >= 5 else {}
        m_nav = compute_metrics(sub_te["target_price"], sub_te["current_price"]) if len(sub_te) >= 5 else {}

        pct_7d = float((grp_full["target_gap_days"] <= 7).mean() * 100.0)
        mean_gap = float(grp_full["target_gap_days"].mean())
        obs_count = int(len(grp_full))
        last_obs_dt = grp_full["target_date"].max()

        if obs_count >= 900 and pct_7d >= 90.0 and last_obs_dt >= pd.Timestamp("2025-01-01"):
            readiness = "HIGH"
        elif obs_count >= 500 and pct_7d >= 75.0:
            readiness = "MODERATE"
        else:
            readiness = "LOW"

        w_grp = weekly_df[(weekly_df["Commodity"] == crop) & (weekly_df["Market"] == market)].sort_values("Week_Start")
        latest_w = w_grp.iloc[-1]

        market_eval_rows.append({
            "Commodity": crop,
            "District": str(grp_full["District"].iloc[-1]),
            "Market": market,
            "feature_rows": obs_count,
            "test_rows": int(len(sub_te)),
            "readiness": readiness,
            "pct_7d_gaps": round(pct_7d, 2),
            "mean_gap_days": round(mean_gap, 2),
            "model_test_mae": m_mod.get("mae"),
            "naive_test_mae": m_nav.get("mae"),
            "model_test_rmse": m_mod.get("rmse"),
            "naive_test_rmse": m_nav.get("rmse"),
            "model_test_smape": m_mod.get("smape"),
        })

        supported_markets_meta.append({
            "crop": str(crop),
            "district": str(grp_full["District"].iloc[-1]),
            "market": str(market),
            "observations": int(len(w_grp)),
            "featureRows": obs_count,
            "firstObservationDate": w_grp["Week_Start"].min().strftime("%Y-%m-%d"),
            "lastObservationDate": latest_w["Week_Start"].strftime("%Y-%m-%d"),
            "latestModalPrice": round(float(latest_w["Weekly_Modal_Price"]), 2),
            "meanTargetGapDays": round(mean_gap, 2),
            "pctWeeklyConsecutive7d": round(pct_7d, 2),
            "readinessTier": readiness,
            "testMae": m_mod.get("mae"),
            "testRmse": m_mod.get("rmse"),
            "testSmape": m_mod.get("smape"),
        })

    pd.DataFrame(market_eval_rows).to_csv(PRICE_MODELS_DIR / "model_comparison_by_market.csv", index=False)

    # 5. Optional Multi-Step Horizon Models (Step 2 ~14d, Step 3 ~21d)
    horizon_bundles: dict[int, Any] = {1: step1_bundle["crop_models"]}
    horizon_metrics: dict[str, Any] = {
        "1": {
            "label": "Next Market Observation (~7-9 days avg)",
            "nominalDays": 7,
            "supported": True,
            "valMetrics": compute_metrics(val_df["target_price"], step1_bundle["val_preds"]),
            "testMetrics": compute_metrics(test_df["target_price"], step1_bundle["test_preds"]),
            "naiveTestMetrics": compute_metrics(test_df["target_price"], test_df["current_price"]),
            "testIntervalCoveragePct": round(
                float(((test_eval["target_price"] >= test_eval["pred_low"]) & (test_eval["target_price"] <= test_eval["pred_high"])).mean() * 100.0),
                2,
            ),
            "directionalMetricsTest": step1_bundle["overall_dir_test"],
        }
    }

    for step, nom_days in [(2, 14), (3, 21)]:
        print(f"  [MultiStep] Training Step {step} (~{nom_days}d)...", flush=True)
        step_df = _build_multi_step_frame(weekly_df, step=step, cleaned_df=cleaned_df)
        s_tr, s_va, s_te, _, _ = strict_chronological_split(step_df)
        s_bundle = _train_per_crop_quantile_bundle(
            s_tr, s_va, s_te, train_max_gap=step * 14,
            train_directional=False, max_iter_point=180, max_iter_quant=140,
        )
        s_te_m = compute_metrics(s_te["target_price"], s_bundle["test_preds"])
        s_nav_m = compute_metrics(s_te["target_price"], s_te["current_price"])
        beats_naive_rmse = (
            s_te_m["rmse"] is not None
            and s_nav_m["rmse"] is not None
            and s_te_m["rmse"] <= s_nav_m["rmse"]
        )
        cov_s = float(((s_te["target_price"] >= s_bundle["test_low"]) & (s_te["target_price"] <= s_bundle["test_high"])).mean() * 100.0)
        horizon_bundles[step] = s_bundle["crop_models"]
        horizon_metrics[str(step)] = {
            "label": f"{step} Observed Market Weeks (~{nom_days} days nominal)",
            "nominalDays": nom_days,
            "supported": bool(beats_naive_rmse),
            "valMetrics": compute_metrics(s_va["target_price"], s_bundle["val_preds"]),
            "testMetrics": s_te_m,
            "naiveTestMetrics": s_nav_m,
            "testIntervalCoveragePct": round(cov_s, 2),
            "directionalMetricsTest": s_bundle["overall_dir_test"],
            "cropSummaries": s_bundle["crop_summaries"],
        }

    # 6. Persist artifacts & rich metadata
    artifact = {
        "modelVersion": MODEL_VERSION,
        "horizonBundles": horizon_bundles,
        "featureColumns": NUMERIC_FEATURE_COLUMNS + ["Market", "District"],
        "supportedCrops": SUPPORTED_CROPS,
    }
    joblib.dump(artifact, PRICE_MODEL_PATH, compress=3)

    metadata: dict[str, Any] = {
        "modelVersion": MODEL_VERSION,
        "selectedModel": "HistGBR_PerCrop_L1_Spatial",
        "algorithm": "Per-Crop HistGradientBoostingRegressor (L1 Median + Daily Microstructure + Cross-Market Spatial + Conformal Q10/Q90 + Directional Classifiers)",
        "trainedAt": datetime.now(timezone.utc).isoformat(),
        "trainingDurationSeconds": round(time.time() - t_start, 2),
        "datasetProvenance": {
            "sourceName": "DHIVAKARNAIDUSUNKARI/mandi-india-daily-prices-2001-2026 (HuggingFace)",
            "originalProvider": "AGMARKNET / data.gov.in (Ministry of Agriculture & Farmers Welfare, Govt. of India)",
            "license": "Government Open Data License - India (GODL-India); verify third-party redistribution terms",
            "hasArrivalsVolume": False,
            "priceAggregationMethod": "Unweighted median modal price (not volume-weighted)",
            "priceUnit": "INR/quintal (AGMARKNET convention)",
            "priceUnitConfirmedInDatasetSchema": False,
            "priceUnitNote": "Source Parquet schema lacks an explicit unit column; AGMARKNET Karnataka modal prices (median Rs 800-1100) follow Rs/Quintal convention. Users must verify local mandi quotation unit before financial calculations.",
            "isLiveFeed": False,
        },
        "datasetDateRange": {
            "cleanedDailyFirstDate": cleaned_df["Arrival_Date"].min().strftime("%Y-%m-%d"),
            "cleanedDailyLastDate": cleaned_df["Arrival_Date"].max().strftime("%Y-%m-%d"),
            "weeklyHighVolumeLastDate": weekly_df["Week_Start"].max().strftime("%Y-%m-%d"),
            "trainStart": train_df["Week_Start"].min().strftime("%Y-%m-%d"),
            "trainTargetEnd": train_df["target_date"].max().strftime("%Y-%m-%d"),
            "valStart": val_df["Week_Start"].min().strftime("%Y-%m-%d"),
            "valTargetEnd": val_df["target_date"].max().strftime("%Y-%m-%d"),
            "testStart": test_df["Week_Start"].min().strftime("%Y-%m-%d"),
            "testTargetEnd": test_df["target_date"].max().strftime("%Y-%m-%d"),
        },
        "sampleCounts": {
            "cleanedKarnatakaDailyRows": int(len(cleaned_df)),
            "weeklyEligibleObservations": int(len(weekly_df)),
            "supervisedFeatureRows": int(len(df)),
            "trainSamples": int(len(train_df)),
            "valSamples": int(len(val_df)),
            "testSamples": int(len(test_df)),
            "boundaryExcludedOverlapRows": int(len(df) - len(train_df) - len(val_df) - len(test_df)),
            "cropMarketCombinations": int(len(supported_markets_meta)),
        },
        "supportedCrops": SUPPORTED_CROPS,
        "supportedHorizons": {
            k: {
                "step": int(k),
                "nominalDays": v["nominalDays"],
                "label": v["label"],
                "supported": v["supported"],
                "testMetrics": v["testMetrics"],
                "naiveTestMetrics": v["naiveTestMetrics"],
                "testIntervalCoveragePct": v["testIntervalCoveragePct"],
                "directionalMetricsTest": v.get("directionalMetricsTest", {}),
            }
            for k, v in horizon_metrics.items()
        },
        "overallMetrics": {
            "selectedModelTest": horizon_metrics["1"]["testMetrics"],
            "selectedModelVal": horizon_metrics["1"]["valMetrics"],
            "naiveBaselineTest": horizon_metrics["1"]["naiveTestMetrics"],
            "naiveBaselineVal": compute_metrics(val_df["target_price"], val_df["current_price"]),
            "testInterval80CoveragePct": horizon_metrics["1"]["testIntervalCoveragePct"],
            "directionalMetricsTest": step1_bundle["overall_dir_test"],
        },
        "benchmarkComparison": benchmark_rows,
        "cropMetrics": step1_bundle["crop_summaries"],
        "gapBucketMetrics": gap_rows,
        "supportedMarkets": supported_markets_meta,
    }

    with PRICE_METADATA_PATH.open("w", encoding="utf-8") as fh:
        json.dump(metadata, fh, indent=2)

    return metadata
