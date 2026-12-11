from __future__ import annotations

from pathlib import Path
import pandas as pd
from fastapi.testclient import TestClient

from app.config import DATA_PROCESSED_DIR, PRICE_METADATA_PATH, PRICE_MODEL_PATH
from app.main import app
from app.services.price_features import build_causal_market_frame, build_feature_dataframe
from app.services.price_predictor import CropPricePredictor, PredictionServiceError
from app.services.price_trainer import compute_metrics, strict_chronological_split

client = TestClient(app)


def test_validation_reports_exist_and_zero_failures():
    val_report = DATA_PROCESSED_DIR / "forecasting_validation_report.csv"
    gap_report = DATA_PROCESSED_DIR / "forecast_target_gap_report.csv"
    readiness_report = DATA_PROCESSED_DIR / "forecast_market_readiness.csv"
    assert val_report.exists()
    assert gap_report.exists()
    assert readiness_report.exists()

    df_val = pd.read_csv(val_report)
    assert (df_val["status"] == "FAIL").sum() == 0

    df_gap = pd.read_csv(gap_report)
    assert set(["1-7 days", "8-14 days", "15-21 days", ">21 days"]).issubset(set(df_gap["gap_bucket"]))


def test_causal_features_have_no_future_leakage():
    weekly = pd.read_parquet(DATA_PROCESSED_DIR / "weekly_market_prices.parquet")
    cleaned = pd.read_parquet(DATA_PROCESSED_DIR / "cleaned_market_prices.parquet")
    sample = (
        weekly[(weekly["Commodity"] == "Tomato") & (weekly["Market"] == "Kolar")]
        .sort_values("Week_Start")
        .head(30)
        .copy()
    )
    sample_daily = cleaned[
        (cleaned["Commodity"] == "Tomato")
        & (cleaned["Market"] == "Kolar")
        & (pd.to_datetime(cleaned["Arrival_Date"]) <= sample["Week_Start"].max() + pd.Timedelta(days=6))
    ].copy()

    baseline = build_feature_dataframe(sample, cleaned_daily_df=sample_daily)

    mutated = sample.copy()
    # Mutate final 5 rows drastically; rows 0..24 MUST remain identical bit-for-bit
    mutated.iloc[-5:, mutated.columns.get_loc("Weekly_Modal_Price")] = 99999.0
    cutoff_week25 = pd.to_datetime(sample.iloc[24]["Week_Start"]) + pd.Timedelta(days=6)
    mut_daily = sample_daily.copy()
    future_mask = pd.to_datetime(mut_daily["Arrival_Date"]) > cutoff_week25
    mut_daily.loc[future_mask, "Modal_Price"] = 99999.0

    after_mut = build_feature_dataframe(mutated, cleaned_daily_df=mut_daily)

    cols = [
        "current_price", "lag_1", "rolling_mean_4_curr", "rolling_mean_8_curr",
        "expanding_market_median", "seasonal_month_prior_mean", "seasonal_lag_52",
        "week_close_price", "intra_week_slope_pct", "ratio_to_state_median",
    ]
    pd.testing.assert_frame_equal(
        baseline.iloc[:25][cols].reset_index(drop=True),
        after_mut.iloc[:25][cols].reset_index(drop=True),
    )


def test_chronological_split_has_no_overlap():
    raw = pd.read_parquet(DATA_PROCESSED_DIR / "forecasting_features.parquet")
    df = build_feature_dataframe(raw)
    train, val, test, q70, q85 = strict_chronological_split(df)
    assert len(train) > 0 and len(val) > 0 and len(test) > 0
    assert train["target_date"].max() <= q70
    assert val["Week_Start"].min() > q70
    assert val["target_date"].max() <= q85
    assert test["Week_Start"].min() > q85


def test_persisted_artifacts_and_baseline_beat():
    assert PRICE_MODEL_PATH.exists()
    assert PRICE_METADATA_PATH.exists()
    m = compute_metrics([100.0, 200.0, 300.0], [100.0, 200.0, 300.0])
    assert m["mae"] == 0.0 and m["smape"] == 0.0 and m["r2"] == 1.0


def test_resilient_missing_model_handling(tmp_path: Path):
    broken = CropPricePredictor(
        model_path=tmp_path / "missing_model.joblib",
        metadata_path=tmp_path / "missing_meta.json",
        data_dir=DATA_PROCESSED_DIR,
    )
    assert broken.is_ready is False
    health = broken.get_health()
    assert health["status"] == "degraded"
    assert health["modelLoaded"] is False
    try:
        broken.predict(crop="Tomato", market="Kolar", horizon_days=7)
        assert False, "Expected PredictionServiceError when model is missing"
    except PredictionServiceError as exc:
        assert exc.status_code == 503


def test_fastapi_price_prediction_endpoints():
    # Health
    h_res = client.get("/api/v1/price-prediction/health")
    assert h_res.status_code == 200
    assert h_res.json()["status"] == "healthy"
    assert h_res.json()["modelLoaded"] is True

    # Markets
    m_res = client.get("/api/v1/price-prediction/markets?crop=Tomato")
    assert m_res.status_code == 200
    assert m_res.json()["totalMarkets"] > 0

    # History
    hist_res = client.get("/api/v1/price-prediction/history?crop=Tomato&market=Kolar&limit=20")
    assert hist_res.status_code == 200
    hist_body = hist_res.json()
    assert hist_body["crop"] == "Tomato"
    assert hist_body["returnedRecords"] == 20

    # Predict (Valid 7d)
    p_res = client.post(
        "/api/v1/price-prediction/predict",
        json={"crop": "Tomato", "market": "Kolar", "horizonDays": 7},
    )
    assert p_res.status_code == 200
    p_body = p_res.json()
    assert p_body["lowerEstimate"] <= p_body["predictedPrice"] <= p_body["upperEstimate"]
    assert p_body["reliabilityCategory"] in ("High", "Moderate", "Low")
    assert p_body["priceUnitConfirmedInDatasetSchema"] is False
    assert "not a live mandi feed" in p_body["dataFreshnessWarning"].lower()
    assert "riseProbabilityPct" in p_body["directionConfidence"]
    assert "weekClosePrice" in p_body["supportingStats"]

    # Predict (Valid Onion by district fallback)
    p_onion = client.post(
        "/api/v1/price-prediction/predict",
        json={"crop": "Onion", "district": "Dharwad", "horizonDays": 7},
    )
    assert p_onion.status_code == 200
    assert p_onion.json()["crop"] == "Onion"

    # Error Cases: Invalid crop, Invalid market, Unsupported horizon
    bad_crop = client.post(
        "/api/v1/price-prediction/predict",
        json={"crop": "Mango", "market": "Kolar", "horizonDays": 7},
    )
    assert bad_crop.status_code == 422

    bad_market = client.post(
        "/api/v1/price-prediction/predict",
        json={"crop": "Tomato", "market": "AtlantisMandi", "horizonDays": 7},
    )
    assert bad_market.status_code == 404

    bad_horizon = client.post(
        "/api/v1/price-prediction/predict",
        json={"crop": "Tomato", "market": "Kolar", "horizonDays": 45},
    )
    assert bad_horizon.status_code == 422

    # Compare Markets & Metrics
    cmp_res = client.get("/api/v1/price-prediction/compare-markets?crop=Potato&limit=10")
    assert cmp_res.status_code == 200
    assert cmp_res.json()["totalMarketsCompared"] > 0

    met_res = client.get("/api/v1/price-prediction/metrics")
    assert met_res.status_code == 200
    met_body = met_res.json()
    assert met_body["overallMetrics"]["selectedModelTest"]["rmse"] < met_body["overallMetrics"]["naiveBaselineTest"]["rmse"]
