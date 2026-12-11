"""
FARMlink AI V6.1 - Crop Price Prediction & Historical Market Intelligence Service
Loads persisted per-crop Scikit-learn quantile & directional classifier artifacts cleanly
with resilient error handling and zero training-serving feature skew.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd

from app.config import DATA_PROCESSED_DIR, PRICE_METADATA_PATH, PRICE_MODEL_PATH
from app.services.price_features import build_feature_dataframe

CANONICAL_CROPS = {"onion": "Onion", "potato": "Potato", "tomato": "Tomato"}
HORIZON_DAY_TO_STEP = {7: 1, 14: 2, 21: 3}
ALLOWED_HORIZONS = (7, 14, 21)


class PredictionServiceError(Exception):
    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class CropPricePredictor:
    def __init__(
        self,
        model_path: Path = PRICE_MODEL_PATH,
        metadata_path: Path = PRICE_METADATA_PATH,
        data_dir: Path = DATA_PROCESSED_DIR,
    ):
        self.model_path = model_path
        self.metadata_path = metadata_path
        self.data_dir = data_dir

        self.artifact: dict[str, Any] | None = None
        self.metadata: dict[str, Any] = {}
        self.load_error: str | None = None
        self.weekly_df: pd.DataFrame | None = None
        self.enriched_latest_map: dict[tuple[str, str], pd.DataFrame] = {}
        self.review_week_map: dict[tuple[str, str, str], int] = {}
        self.cleaned_last_date: str = "2026-04-18"
        self.reload()

    def reload(self) -> None:
        self.artifact = None
        self.metadata = {}
        self.load_error = None
        self.enriched_latest_map = {}

        weekly_file = self.data_dir / "weekly_market_prices.parquet"
        cleaned_file = self.data_dir / "cleaned_market_prices.parquet"
        cleaned_daily_df: pd.DataFrame | None = None

        try:
            if weekly_file.exists():
                wdf = pd.read_parquet(weekly_file)
                wdf["Week_Start"] = pd.to_datetime(wdf["Week_Start"])
                wdf = wdf.sort_values(["Commodity", "Market", "Week_Start"]).reset_index(drop=True)
                self.weekly_df = wdf

            if cleaned_file.exists():
                cdf = pd.read_parquet(
                    cleaned_file,
                    columns=[
                        "Commodity",
                        "Market",
                        "Arrival_Date",
                        "Modal_Price",
                        "Variety_Count",
                        "Review_Record_Count",
                    ],
                )
                cdf["Arrival_Date"] = pd.to_datetime(cdf["Arrival_Date"])
                self.cleaned_last_date = cdf["Arrival_Date"].max().strftime("%Y-%m-%d")
                cleaned_daily_df = cdf

                flagged = cdf[cdf["Review_Record_Count"] > 0].copy()
                if not flagged.empty:
                    flagged["Week_Str"] = (
                        flagged["Arrival_Date"].dt.to_period("W-SUN").dt.start_time.dt.strftime("%Y-%m-%d")
                    )
                    rev = (
                        flagged.groupby(["Commodity", "Market", "Week_Str"])["Review_Record_Count"]
                        .sum()
                        .to_dict()
                    )
                    self.review_week_map = {(str(k[0]), str(k[1]), str(k[2])): int(v) for k, v in rev.items()}

            if self.weekly_df is not None and not self.weekly_df.empty:
                enriched_all = build_feature_dataframe(self.weekly_df, cleaned_daily_df=cleaned_daily_df)
                for (c, m), grp in enriched_all.groupby(["Commodity", "Market"], sort=False):
                    grp_sorted = grp.sort_values("Week_Start")
                    self.enriched_latest_map[(str(c), str(m))] = grp_sorted.iloc[[-1]].copy()
        except Exception as exc:
            self.load_error = f"Failed to load Karnataka market history parquet data: {exc}"
            return

        if not self.model_path.exists() or not self.metadata_path.exists():
            self.load_error = (
                "Crop price prediction model artifacts are not trained yet. "
                "Trigger admin training or run train_price_models.py."
            )
            return

        try:
            loaded = joblib.load(self.model_path)
            with self.metadata_path.open("r", encoding="utf-8") as fh:
                meta = json.load(fh)
            if not isinstance(loaded, dict) or "horizonBundles" not in loaded:
                raise ValueError("Incompatible price prediction model artifact structure")
            self.artifact = loaded
            self.metadata = meta
        except Exception as exc:
            self.artifact = None
            self.metadata = {}
            self.load_error = f"Failed to load price prediction model artifact: {exc}"

    @property
    def is_ready(self) -> bool:
        return (
            self.artifact is not None
            and self.weekly_df is not None
            and self.load_error is None
        )

    def _require_ready(self) -> None:
        if not self.is_ready:
            raise PredictionServiceError(
                self.load_error or "Price prediction model is currently unavailable.",
                status_code=503,
            )

    @staticmethod
    def normalize_crop(crop: str) -> str:
        key = str(crop or "").strip().lower()
        if key not in CANONICAL_CROPS:
            raise PredictionServiceError(
                f"Unsupported crop '{crop}'. Supported crops: Onion, Potato, Tomato.",
                status_code=422,
            )
        return CANONICAL_CROPS[key]

    def _resolve_market(self, canonical_crop: str, market: str | None, district: str | None) -> tuple[str, str]:
        assert self.weekly_df is not None
        crop_df = self.weekly_df[self.weekly_df["Commodity"] == canonical_crop]
        if crop_df.empty:
            raise PredictionServiceError(f"No historical market records found for {canonical_crop}.", status_code=404)

        if market and market.strip():
            target_m = market.strip().lower()
            matched = crop_df[crop_df["Market"].str.lower() == target_m]
            if matched.empty:
                partial = crop_df[crop_df["Market"].str.lower().str.contains(target_m, regex=False)]
                unique_markets = partial["Market"].unique().tolist()
                if len(unique_markets) == 1:
                    matched = partial
                else:
                    raise PredictionServiceError(
                        f"Market '{market}' has insufficient or missing historical data for {canonical_crop}.",
                        status_code=404,
                    )
            resolved_market = str(matched["Market"].iloc[0])
            resolved_district = str(matched["District"].iloc[-1])
            return resolved_market, resolved_district

        if district and district.strip():
            target_d = district.strip().lower()
            matched = crop_df[crop_df["District"].str.lower() == target_d]
            if matched.empty:
                raise PredictionServiceError(
                    f"No supervised historical mandi coverage in district '{district}' for {canonical_crop}.",
                    status_code=404,
                )
            top_m = str(matched.groupby("Market").size().sort_values(ascending=False).index[0])
            top_d = str(matched[matched["Market"] == top_m]["District"].iloc[-1])
            return top_m, top_d

        raise PredictionServiceError("Either 'market' or 'district' must be specified.", status_code=422)

    def get_health(self) -> dict[str, Any]:
        return {
            "status": "healthy" if self.is_ready else "degraded",
            "modelLoaded": self.artifact is not None,
            "historyLoaded": self.weekly_df is not None,
            "loadError": self.load_error,
            "modelVersion": self.metadata.get("modelVersion"),
            "algorithm": self.metadata.get("algorithm"),
            "trainedAt": self.metadata.get("trainedAt"),
            "supportedCrops": self.metadata.get("supportedCrops", ["Onion", "Potato", "Tomato"]),
            "datasetDateRange": self.metadata.get("datasetDateRange", {}),
            "datasetProvenance": self.metadata.get("datasetProvenance", {}),
        }

    def get_markets(self, crop: str | None = None, district: str | None = None) -> dict[str, Any]:
        if self.weekly_df is None:
            raise PredictionServiceError("Market history dataset not loaded.", status_code=503)

        markets = list(self.metadata.get("supportedMarkets", []))
        if not markets:
            for (c, m), grp in self.weekly_df.groupby(["Commodity", "Market"]):
                grp = grp.sort_values("Week_Start")
                markets.append({
                    "crop": str(c),
                    "district": str(grp["District"].iloc[-1]),
                    "market": str(m),
                    "observations": int(len(grp)),
                    "firstObservationDate": grp["Week_Start"].min().strftime("%Y-%m-%d"),
                    "lastObservationDate": grp["Week_Start"].max().strftime("%Y-%m-%d"),
                    "latestModalPrice": round(float(grp["Weekly_Modal_Price"].iloc[-1]), 2),
                })

        if crop:
            norm_crop = self.normalize_crop(crop)
            markets = [m for m in markets if m["crop"] == norm_crop]
        if district:
            d_low = district.strip().lower()
            markets = [m for m in markets if str(m["district"]).lower() == d_low]

        crops_list = sorted({m["crop"] for m in markets}) if markets else ["Onion", "Potato", "Tomato"]
        districts_list = sorted({m["district"] for m in markets})

        return {
            "success": True,
            "state": "Karnataka",
            "totalMarkets": len(markets),
            "crops": crops_list,
            "districts": districts_list,
            "supportedHorizons": self.metadata.get("supportedHorizons", {}),
            "datasetProvenance": self.metadata.get("datasetProvenance", {}),
            "datasetDateRange": self.metadata.get("datasetDateRange", {}),
            "markets": markets,
        }

    def get_history(
        self,
        crop: str,
        market: str | None = None,
        district: str | None = None,
        start_date: str | None = None,
        end_date: str | None = None,
        limit: int = 104,
    ) -> dict[str, Any]:
        if self.weekly_df is None:
            raise PredictionServiceError("Market history dataset not loaded.", status_code=503)

        canonical_crop = self.normalize_crop(crop)
        resolved_market, resolved_district = self._resolve_market(canonical_crop, market, district)

        sub = self.weekly_df[
            (self.weekly_df["Commodity"] == canonical_crop)
            & (self.weekly_df["Market"] == resolved_market)
        ].sort_values("Week_Start").copy()

        if start_date:
            sd = pd.to_datetime(start_date, errors="coerce")
            if pd.isna(sd):
                raise PredictionServiceError(f"Invalid startDate: {start_date}", status_code=422)
            sub = sub[sub["Week_Start"] >= sd]
        if end_date:
            ed = pd.to_datetime(end_date, errors="coerce")
            if pd.isna(ed):
                raise PredictionServiceError(f"Invalid endDate: {end_date}", status_code=422)
            sub = sub[sub["Week_Start"] <= ed]

        total_matching = int(len(sub))
        if limit > 0 and len(sub) > limit:
            sub = sub.iloc[-limit:]

        records = []
        for _, row in sub.iterrows():
            dt_str = row["Week_Start"].strftime("%Y-%m-%d")
            records.append({
                "date": dt_str,
                "modalPrice": round(float(row["Weekly_Modal_Price"]), 2),
                "minPrice": round(float(row["Weekly_Min_Price"]), 2) if pd.notna(row["Weekly_Min_Price"]) else None,
                "maxPrice": round(float(row["Weekly_Max_Price"]), 2) if pd.notna(row["Weekly_Max_Price"]) else None,
                "observationCount": int(row["Observation_Count"]),
                "reviewFlagCount": self.review_week_map.get((canonical_crop, resolved_market, dt_str), 0),
            })

        prov = self.metadata.get("datasetProvenance", {})
        return {
            "success": True,
            "crop": canonical_crop,
            "district": resolved_district,
            "market": resolved_market,
            "totalRecords": total_matching,
            "returnedRecords": len(records),
            "priceUnit": prov.get("priceUnit", "INR/quintal (AGMARKNET convention)"),
            "priceUnitConfirmedInDatasetSchema": bool(prov.get("priceUnitConfirmedInDatasetSchema", False)),
            "records": records,
        }

    def predict(
        self,
        crop: str,
        market: str | None = None,
        district: str | None = None,
        horizon_days: int = 7,
    ) -> dict[str, Any]:
        self._require_ready()
        assert self.artifact is not None and self.weekly_df is not None

        if horizon_days not in ALLOWED_HORIZONS:
            raise PredictionServiceError(
                f"Unsupported forecast horizon ({horizon_days} days). "
                "Validated weekly observation horizons are 7 days (next market week), 14 days, or 21 days where supported.",
                status_code=422,
            )

        step = HORIZON_DAY_TO_STEP[horizon_days]
        horizons_meta = self.metadata.get("supportedHorizons", {})
        step_meta = horizons_meta.get(str(step))
        if step not in self.artifact["horizonBundles"] or not step_meta or not step_meta.get("supported", False):
            raise PredictionServiceError(
                f"Horizon of {horizon_days} days ({step} market steps) is not supported because validation metrics did not justify reliable multi-step forecasts.",
                status_code=422,
            )

        canonical_crop = self.normalize_crop(crop)
        resolved_market, resolved_district = self._resolve_market(canonical_crop, market, district)

        grp = self.weekly_df[
            (self.weekly_df["Commodity"] == canonical_crop)
            & (self.weekly_df["Market"] == resolved_market)
        ].sort_values("Week_Start").copy()

        if len(grp) < 12:
            raise PredictionServiceError(
                f"Insufficient historical observations ({len(grp)}) for {canonical_crop} in {resolved_market}.",
                status_code=422,
            )

        latest_row = self.enriched_latest_map.get((canonical_crop, resolved_market))
        if latest_row is None:
            latest_row = build_feature_dataframe(grp).iloc[[-1]].copy()

        if latest_row[["current_price", "lag_1", "lag_2", "lag_4", "lag_8"]].isna().to_numpy().any():
            raise PredictionServiceError(
                f"Incomplete lag sequence at latest observation for {canonical_crop} in {resolved_market}.",
                status_code=422,
            )

        crop_bundle = self.artifact["horizonBundles"][step][canonical_crop]
        pre = crop_bundle["preprocessor"]
        cols = crop_bundle["feature_columns"]
        X_last = pre.transform(latest_row[cols])

        curr_price = float(latest_row["current_price"].iloc[0])
        lr_mid = float(np.clip(crop_bundle["point_model"].predict(X_last)[0], -1.5, 1.5))
        lr_lo = float(min(np.clip(crop_bundle["low_model"].predict(X_last)[0], -1.5, 1.5), lr_mid))
        lr_hi = float(max(np.clip(crop_bundle["high_model"].predict(X_last)[0], -1.5, 1.5), lr_mid))
        pad = float(crop_bundle.get("conformal_log_pad", 0.0))

        pred_price = round(curr_price * float(np.exp(lr_mid)), 2)
        lower_est = round(curr_price * float(np.exp(lr_lo - pad)), 2)
        upper_est = round(curr_price * float(np.exp(lr_hi + pad)), 2)

        change_amt = round(pred_price - curr_price, 2)
        change_pct = round((change_amt / curr_price) * 100.0, 2) if curr_price > 0 else 0.0
        if change_pct >= 2.0:
            trend = "UP"
        elif change_pct <= -2.0:
            trend = "DOWN"
        else:
            trend = "STABLE"

        # Dedicated Directional Classifiers (when present in bundle)
        direction_conf: dict[str, Any] = {}
        if "dir_binary_clf" in crop_bundle and "dir_trend_clf" in crop_bundle:
            rise_prob = float(crop_bundle["dir_binary_clf"].predict_proba(X_last)[0, 1])
            bin_thr = float(crop_bundle.get("dir_binary_threshold", 0.50))
            t3_probs = crop_bundle["dir_trend_clf"].predict_proba(X_last)[0]
            classes_3 = [int(c) for c in crop_bundle["dir_trend_clf"].classes_]
            class_map = {1: "UP", 0: "STABLE", -1: "DOWN"}
            best_cls_idx = int(np.argmax(t3_probs))
            direction_conf = {
                "riseProbabilityPct": round(rise_prob * 100.0, 1),
                "binaryF1ThresholdPct": round(bin_thr * 100.0, 1),
                "riseSignal": bool(rise_prob >= bin_thr),
                "calibratedTrendClass": class_map.get(classes_3[best_cls_idx], "STABLE"),
                "calibratedTrendProbPct": round(float(t3_probs[best_cls_idx]) * 100.0, 1),
            }

        last_obs_dt = latest_row["Week_Start"].iloc[0]
        last_obs_str = last_obs_dt.strftime("%Y-%m-%d")
        today_dt = pd.Timestamp(datetime.now(timezone.utc).date())
        days_stale = max(0, int((today_dt - last_obs_dt).days))

        market_meta = next(
            (
                m
                for m in self.metadata.get("supportedMarkets", [])
                if m["crop"] == canonical_crop and m["market"] == resolved_market
            ),
            {},
        )
        mean_gap_1 = float(market_meta.get("meanTargetGapDays", 8.7))
        expected_gap = round(mean_gap_1 * step, 1)
        pct_7d = float(market_meta.get("pctWeeklyConsecutive7d", 85.0))
        readiness = str(market_meta.get("readinessTier", "MODERATE"))
        test_smape = market_meta.get("testSmape")

        reliability_reasons: list[str] = []
        if readiness == "HIGH":
            reliability_reasons.append(
                f"High historical volume ({len(grp):,} weekly reports; {pct_7d:.1f}% consecutive 7-day transitions)"
            )
        else:
            reliability_reasons.append(
                f"Moderate historical density ({len(grp):,} weekly reports; {pct_7d:.1f}% consecutive 7-day transitions)"
            )

        if step > 1:
            reliability_reasons.append(
                f"Multi-step ({horizon_days}d nominal / ~{expected_gap}d expected gap) forecasts carry wider compounding uncertainty"
            )

        recent_tail = grp.iloc[-8:]
        recent_gaps = recent_tail["Week_Start"].diff().dt.days.dropna()
        has_recent_hiatus = bool((recent_gaps > 21).any()) if not recent_gaps.empty else False
        recent_flagged_weeks = sum(
            self.review_week_map.get((canonical_crop, resolved_market, d.strftime("%Y-%m-%d")), 0)
            for d in recent_tail["Week_Start"]
        )

        if has_recent_hiatus:
            reliability_reasons.append("Recent reporting gap >21 days reduces continuity")
        if recent_flagged_weeks > 0:
            reliability_reasons.append("Recent period includes flagged extreme source price review record(s)")
        if test_smape is not None:
            reliability_reasons.append(f"Held-out 2022-2025 test SMAPE in {resolved_market}: {test_smape:.1f}%")

        interval_ratio = (upper_est - lower_est) / pred_price if pred_price > 0 else 1.0
        if (
            step == 1
            and readiness == "HIGH"
            and not has_recent_hiatus
            and (test_smape is None or test_smape <= 20.0)
            and interval_ratio <= 0.70
        ):
            reliability_cat = "High"
        elif step <= 2 and not has_recent_hiatus and (test_smape is None or test_smape <= 32.0):
            reliability_cat = "Moderate"
        else:
            reliability_cat = "Low"

        interval_cov = step_meta.get("testIntervalCoveragePct")
        if step == 1:
            crop_cov = self.metadata.get("cropMetrics", {}).get(canonical_crop, {}).get("testIntervalCoveragePct")
            if crop_cov is not None:
                interval_cov = crop_cov

        interval_reliable = bool(interval_cov is not None and interval_cov >= 70.0 and not has_recent_hiatus)
        uncertainty_note = (
            f"Empirical 80% conformal quantile range calibrated on chronological 2019-2022 validation residuals "
            f"(observed 2022-2025 test coverage: {interval_cov:.1f}%)."
            if interval_cov is not None
            else "Empirical residual prediction band; treat as advisory guidance."
        )

        freshness_warning = (
            f"Historical dataset is NOT a live mandi feed. Last observation for {resolved_market} is {last_obs_str} "
            f"({days_stale} days prior; overall Karnataka dataset ends {self.cleaned_last_date})."
        )

        recent_slice = grp.iloc[-16:]
        recent_history = [
            {
                "date": r["Week_Start"].strftime("%Y-%m-%d"),
                "modalPrice": round(float(r["Weekly_Modal_Price"]), 2),
                "minPrice": round(float(r["Weekly_Min_Price"]), 2) if pd.notna(r["Weekly_Min_Price"]) else None,
                "maxPrice": round(float(r["Weekly_Max_Price"]), 2) if pd.notna(r["Weekly_Max_Price"]) else None,
                "observationCount": int(r["Observation_Count"]),
                "reviewFlagCount": self.review_week_map.get(
                    (canonical_crop, resolved_market, r["Week_Start"].strftime("%Y-%m-%d")), 0
                ),
            }
            for _, r in recent_slice.iterrows()
        ]

        prov = self.metadata.get("datasetProvenance", {})
        return {
            "success": True,
            "crop": canonical_crop,
            "district": resolved_district,
            "market": resolved_market,
            "predictedPrice": pred_price,
            "lowerEstimate": lower_est,
            "upperEstimate": upper_est,
            "intervalLevelPct": 80.0,
            "empiricalTestCoveragePct": interval_cov,
            "intervalReliable": interval_reliable,
            "uncertaintyNote": uncertainty_note,
            "lastObservedPrice": round(curr_price, 2),
            "lastObservationDate": last_obs_str,
            "expectedChangeAmount": change_amt,
            "expectedChangePct": change_pct,
            "trendDirection": trend,
            "requestedHorizonDays": horizon_days,
            "forecastHorizonSteps": step,
            "expectedObservationGapDays": expected_gap,
            "horizonLabel": (
                f"Next Observed Market Week (~{mean_gap_1:.1f} days avg gap)"
                if step == 1
                else f"{step} Observed Market Weeks (~{expected_gap:.1f} days avg gap)"
            ),
            "reliabilityCategory": reliability_cat,
            "reliabilityReasons": reliability_reasons,
            "dataFreshnessWarning": freshness_warning,
            "daysSinceLastObservation": days_stale,
            "priceUnit": prov.get("priceUnit", "INR/quintal (AGMARKNET convention)"),
            "priceUnitConfirmedInDatasetSchema": bool(prov.get("priceUnitConfirmedInDatasetSchema", False)),
            "priceUnitNote": prov.get("priceUnitNote", ""),
            "modelVersion": self.metadata.get("modelVersion", "v6.1"),
            "algorithm": self.metadata.get("algorithm", "HistGradientBoostingRegressor"),
            "advisoryNotice": (
                "Advisory forecast based strictly on historical Karnataka AGMARKNET prices (without arrivals volume). "
                "Does not guarantee future market rates and never alters your listed selling price automatically."
            ),
            "directionConfidence": direction_conf,
            "supportingStats": {
                "weekClosePrice": round(float(latest_row["week_close_price"].iloc[0]), 2),
                "intraWeekSlopePct": round(float(latest_row["intra_week_slope_pct"].iloc[0]) * 100.0, 2),
                "rollingMean4Weeks": round(float(latest_row["rolling_mean_4_curr"].iloc[0]), 2),
                "rollingMean8Weeks": round(float(latest_row["rolling_mean_8_curr"].iloc[0]), 2),
                "volatility4WeeksCvPct": round(float(latest_row["volatility_4_cv"].iloc[0]) * 100.0, 2),
                "seasonalSameMonthMean": round(float(latest_row["seasonal_month_prior_mean"].iloc[0]), 2),
                "stateSpreadRatioPct": round((float(latest_row["ratio_to_state_median"].iloc[0]) - 1.0) * 100.0, 2),
                "historicalObservations": int(len(grp)),
                "readinessTier": readiness,
                "marketTestSmapePct": test_smape,
                "marketTestMae": market_meta.get("testMae"),
            },
            "recentHistory": recent_history,
        }

    def compare_markets(
        self,
        crop: str,
        district: str | None = None,
        horizon_days: int = 7,
        limit: int = 25,
    ) -> dict[str, Any]:
        self._require_ready()
        canonical_crop = self.normalize_crop(crop)
        markets_info = self.get_markets(crop=canonical_crop, district=district)["markets"]
        if not markets_info:
            raise PredictionServiceError(
                f"No supervised markets found for {canonical_crop}" + (f" in {district}" if district else ""),
                status_code=404,
            )

        all_crop_markets = self.get_markets(crop=canonical_crop)["markets"]
        crop_latest_median = float(np.median([m["latestModalPrice"] for m in all_crop_markets]))

        compared = []
        for m in markets_info[:limit]:
            try:
                pred = self.predict(
                    crop=canonical_crop,
                    market=m["market"],
                    horizon_days=horizon_days,
                )
                diff_med = round(pred["lastObservedPrice"] - crop_latest_median, 2)
                diff_pct = round((diff_med / crop_latest_median) * 100.0, 2) if crop_latest_median > 0 else 0.0
                compared.append({
                    "crop": canonical_crop,
                    "district": pred["district"],
                    "market": pred["market"],
                    "lastObservedPrice": pred["lastObservedPrice"],
                    "lastObservationDate": pred["lastObservationDate"],
                    "predictedPrice": pred["predictedPrice"],
                    "lowerEstimate": pred["lowerEstimate"],
                    "upperEstimate": pred["upperEstimate"],
                    "expectedChangePct": pred["expectedChangePct"],
                    "differenceFromCropMedian": diff_med,
                    "differenceFromCropMedianPct": diff_pct,
                    "meanTargetGapDays": float(m.get("meanTargetGapDays", 8.7)),
                    "pctWeeklyConsecutive7d": float(m.get("pctWeeklyConsecutive7d", 85.0)),
                    "historicalObservations": int(m.get("observations", 0)),
                    "reliabilityCategory": pred["reliabilityCategory"],
                    "dataFreshnessWarning": pred["dataFreshnessWarning"],
                    "supportsPrediction": True,
                })
            except PredictionServiceError:
                diff_med = round(float(m["latestModalPrice"]) - crop_latest_median, 2)
                diff_pct = round((diff_med / crop_latest_median) * 100.0, 2) if crop_latest_median > 0 else 0.0
                compared.append({
                    "crop": canonical_crop,
                    "district": m["district"],
                    "market": m["market"],
                    "lastObservedPrice": float(m["latestModalPrice"]),
                    "lastObservationDate": m["lastObservationDate"],
                    "predictedPrice": None,
                    "lowerEstimate": None,
                    "upperEstimate": None,
                    "expectedChangePct": None,
                    "differenceFromCropMedian": diff_med,
                    "differenceFromCropMedianPct": diff_pct,
                    "meanTargetGapDays": float(m.get("meanTargetGapDays", 8.7)),
                    "pctWeeklyConsecutive7d": float(m.get("pctWeeklyConsecutive7d", 85.0)),
                    "historicalObservations": int(m.get("observations", 0)),
                    "reliabilityCategory": "Low",
                    "dataFreshnessWarning": f"Last observation: {m['lastObservationDate']}",
                    "supportsPrediction": False,
                })

        compared.sort(
            key=lambda x: (x["predictedPrice"] if x["predictedPrice"] is not None else x["lastObservedPrice"]),
            reverse=True,
        )

        prov = self.metadata.get("datasetProvenance", {})
        return {
            "success": True,
            "crop": canonical_crop,
            "requestedHorizonDays": horizon_days,
            "cropLatestMedianPrice": round(crop_latest_median, 2),
            "totalMarketsCompared": len(compared),
            "priceUnit": prov.get("priceUnit", "INR/quintal (AGMARKNET convention)"),
            "priceUnitConfirmedInDatasetSchema": bool(prov.get("priceUnitConfirmedInDatasetSchema", False)),
            "advisoryNotice": (
                "Higher mandi prices do NOT automatically guarantee higher farmer profit. "
                "The source dataset has no arrivals volume, transport cost, or mandi commission fields."
            ),
            "markets": compared,
        }

    def get_metrics_summary(self) -> dict[str, Any]:
        self._require_ready()
        return {
            "success": True,
            "modelVersion": self.metadata.get("modelVersion"),
            "selectedModel": self.metadata.get("selectedModel"),
            "algorithm": self.metadata.get("algorithm"),
            "trainedAt": self.metadata.get("trainedAt"),
            "trainingDurationSeconds": self.metadata.get("trainingDurationSeconds"),
            "datasetProvenance": self.metadata.get("datasetProvenance", {}),
            "datasetDateRange": self.metadata.get("datasetDateRange", {}),
            "sampleCounts": self.metadata.get("sampleCounts", {}),
            "overallMetrics": self.metadata.get("overallMetrics", {}),
            "supportedHorizons": self.metadata.get("supportedHorizons", {}),
            "cropMetrics": self.metadata.get("cropMetrics", {}),
            "gapBucketMetrics": self.metadata.get("gapBucketMetrics", []),
            "benchmarkComparison": self.metadata.get("benchmarkComparison", []),
        }


price_predictor_instance = CropPricePredictor()
