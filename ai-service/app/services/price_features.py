"""
Shared strictly-causal feature builder for FARMlink AI V6.x Crop Price Prediction.
Combines weekly lag/rolling/seasonal signals with intra-week daily closing microstructure
and statewide cross-market spatial ratios (all strictly <= prediction origin Week_Start + 6d).
Ensures zero training-serving skew and zero future data leakage.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

BASE_NUMERIC_FEATURE_COLUMNS = [
    "current_price",
    "lag_1",
    "lag_2",
    "lag_4",
    "lag_8",
    "rolling_mean_4_prev",
    "rolling_mean_8_prev",
    "rolling_std_4_prev",
    "rolling_mean_4_curr",
    "rolling_mean_8_curr",
    "rolling_std_4_curr",
    "pct_change_1w",
    "pct_change_2w",
    "pct_change_4w",
    "pct_change_8w",
    "ratio_to_mean_4",
    "ratio_to_mean_8",
    "volatility_4_cv",
    "price_range_pct",
    "days_since_previous",
    "observation_count",
    "expanding_market_median",
    "ratio_to_expanding_median",
    "seasonal_month_prior_mean",
    "ratio_to_seasonal_month",
    "seasonal_lag_52",
    "ratio_to_seasonal_52",
    "sin_month",
    "cos_month",
    "sin_week",
    "cos_week",
]

ENRICHED_EXTRA_NUMERIC_COLUMNS = [
    "week_close_price",
    "close_to_modal_pct",
    "intra_week_slope_pct",
    "close_to_lag1_pct",
    "close_to_mean4_pct",
    "close_to_mean8_pct",
    "intra_daily_cv",
    "ratio_to_state_median",
    "close_to_state_close",
    "state_momentum_1w",
    "state_close_momentum_1w",
    "state_reporting_markets",
    "variety_count_max",
]

NUMERIC_FEATURE_COLUMNS = BASE_NUMERIC_FEATURE_COLUMNS + ENRICHED_EXTRA_NUMERIC_COLUMNS

CATEGORICAL_FEATURE_COLUMNS = [
    "Commodity",
    "Market",
    "District",
]

ALL_FEATURE_COLUMNS = NUMERIC_FEATURE_COLUMNS + CATEGORICAL_FEATURE_COLUMNS


def _safe_ratio(num: pd.Series, den: pd.Series, default: float = 1.0) -> pd.Series:
    safe_den = den.replace(0, np.nan)
    res = num / safe_den
    return res.replace([np.inf, -np.inf], np.nan).fillna(default)


def build_causal_market_frame(group: pd.DataFrame) -> pd.DataFrame:
    """
    Given weekly observations for a single (Commodity, Market) sorted by Week_Start,
    construct origin-safe base features at each Week_Start t using ONLY rows <= t.
    """
    g = group.sort_values("Week_Start").reset_index(drop=True).copy()
    prices = g["Weekly_Modal_Price"].astype(float)

    g["current_price"] = prices

    for lag in (1, 2, 4, 8):
        col = f"lag_{lag}"
        if col not in g.columns:
            g[col] = prices.shift(lag)

    prev_prices = prices.shift(1)
    if "rolling_mean_4" in g.columns:
        g["rolling_mean_4_prev"] = g["rolling_mean_4"].astype(float)
    else:
        g["rolling_mean_4_prev"] = prev_prices.rolling(window=4, min_periods=4).mean()

    if "rolling_mean_8" in g.columns:
        g["rolling_mean_8_prev"] = g["rolling_mean_8"].astype(float)
    else:
        g["rolling_mean_8_prev"] = prev_prices.rolling(window=8, min_periods=8).mean()

    if "rolling_std_4" in g.columns:
        g["rolling_std_4_prev"] = g["rolling_std_4"].astype(float)
    else:
        g["rolling_std_4_prev"] = prev_prices.rolling(window=4, min_periods=4).std()

    g["rolling_mean_4_curr"] = prices.rolling(window=4, min_periods=1).mean()
    g["rolling_mean_8_curr"] = prices.rolling(window=8, min_periods=1).mean()
    g["rolling_std_4_curr"] = prices.rolling(window=4, min_periods=2).std().fillna(0.0)

    g["pct_change_1w"] = _safe_ratio(prices - g["lag_1"], g["lag_1"], default=0.0)
    g["pct_change_2w"] = _safe_ratio(prices - g["lag_2"], g["lag_2"], default=0.0)
    g["pct_change_4w"] = _safe_ratio(prices - g["lag_4"], g["lag_4"], default=0.0)
    g["pct_change_8w"] = _safe_ratio(prices - g["lag_8"], g["lag_8"], default=0.0)

    g["ratio_to_mean_4"] = _safe_ratio(prices, g["rolling_mean_4_curr"], default=1.0)
    g["ratio_to_mean_8"] = _safe_ratio(prices, g["rolling_mean_8_curr"], default=1.0)
    g["volatility_4_cv"] = _safe_ratio(g["rolling_std_4_curr"], g["rolling_mean_4_curr"], default=0.0)

    min_p = g["Weekly_Min_Price"].fillna(prices).astype(float) if "Weekly_Min_Price" in g.columns else prices
    max_p = g["Weekly_Max_Price"].fillna(prices).astype(float) if "Weekly_Max_Price" in g.columns else prices
    g["price_range_pct"] = _safe_ratio((max_p - min_p).clip(lower=0.0), prices, default=0.0)

    if "days_since_previous" not in g.columns:
        g["days_since_previous"] = g["Week_Start"].diff().dt.days.fillna(7)
    g["days_since_previous"] = g["days_since_previous"].astype(float)

    g["observation_count"] = g["Observation_Count"].astype(float) if "Observation_Count" in g.columns else 1.0

    g["expanding_market_median"] = prices.expanding(min_periods=1).median()
    g["ratio_to_expanding_median"] = _safe_ratio(prices, g["expanding_market_median"], default=1.0)

    months = g["Week_Start"].dt.month
    if "month" not in g.columns:
        g["month"] = months
    if "week_of_year" not in g.columns:
        g["week_of_year"] = g["Week_Start"].dt.isocalendar().week.astype(int)

    g["_cal_month"] = months
    seasonal_prior = (
        g.groupby("_cal_month")["Weekly_Modal_Price"]
        .transform(lambda s: s.shift(1).expanding(min_periods=1).mean())
    )
    g["seasonal_month_prior_mean"] = seasonal_prior.fillna(g["expanding_market_median"]).astype(float)
    g["ratio_to_seasonal_month"] = _safe_ratio(prices, g["seasonal_month_prior_mean"], default=1.0)

    week_ns = g["Week_Start"].to_numpy()
    price_arr = prices.to_numpy()
    lag52 = np.empty(len(g), dtype=float)
    left = 0
    for idx in range(len(g)):
        cur_dt = week_ns[idx]
        min_dt = cur_dt - np.timedelta64(415, "D")
        max_dt = cur_dt - np.timedelta64(315, "D")
        while left < idx and week_ns[left] < min_dt:
            left += 1
        best_val = g["seasonal_month_prior_mean"].iloc[idx]
        best_dist = 10**9
        target_dt = cur_dt - np.timedelta64(364, "D")
        j = left
        while j < idx and week_ns[j] <= max_dt:
            dist = abs(int((week_ns[j] - target_dt) / np.timedelta64(1, "D")))
            if dist < best_dist:
                best_dist = dist
                best_val = float(price_arr[j])
            j += 1
        lag52[idx] = best_val

    g["seasonal_lag_52"] = lag52
    g["ratio_to_seasonal_52"] = _safe_ratio(prices, g["seasonal_lag_52"], default=1.0)

    g["sin_month"] = np.sin(2.0 * np.pi * g["month"].astype(float) / 12.0)
    g["cos_month"] = np.cos(2.0 * np.pi * g["month"].astype(float) / 12.0)
    g["sin_week"] = np.sin(2.0 * np.pi * g["week_of_year"].astype(float) / 52.0)
    g["cos_week"] = np.cos(2.0 * np.pi * g["week_of_year"].astype(float) / 52.0)

    g = g.drop(columns=["_cal_month"])
    return g


def build_feature_dataframe(
    df: pd.DataFrame,
    cleaned_daily_df: pd.DataFrame | None = None,
) -> pd.DataFrame:
    """
    Build strictly causal features across all markets, optionally enriched with
    intra-week daily closing prices/slopes (within Week_Start..Week_Start+6d)
    and statewide contemporaneous cross-market ratios (strictly at <= Week_Start).
    """
    work = df.copy()
    work["Week_Start"] = pd.to_datetime(work["Week_Start"])
    if "target_date" in work.columns:
        work["target_date"] = pd.to_datetime(work["target_date"])

    groups = [
        build_causal_market_frame(grp)
        for (_, _), grp in work.groupby(["Commodity", "Market"], sort=False)
    ]
    out = pd.concat(groups, ignore_index=True)

    # 1. Intra-week daily microstructure (all daily rows occur inside [Week_Start, Week_Start+6d],
    # strictly before next week's target_date >= Week_Start+7d)
    if cleaned_daily_df is not None and not cleaned_daily_df.empty:
        cd = cleaned_daily_df.copy()
        cd["Arrival_Date"] = pd.to_datetime(cd["Arrival_Date"])
        cd = cd.sort_values(["Commodity", "Market", "Arrival_Date"])
        cd["Week_Start"] = cd["Arrival_Date"].dt.to_period("W-SUN").dt.start_time

        intra = (
            cd.groupby(["Commodity", "Market", "Week_Start"], as_index=False)
            .agg(
                week_open_price=("Modal_Price", "first"),
                week_close_price=("Modal_Price", "last"),
                daily_mean_price=("Modal_Price", "mean"),
                daily_std_price=("Modal_Price", "std"),
                variety_count_max=("Variety_Count", "max") if "Variety_Count" in cd.columns else ("Modal_Price", "size"),
            )
        )
        intra["daily_std_price"] = intra["daily_std_price"].fillna(0.0)
        out = out.merge(intra, on=["Commodity", "Market", "Week_Start"], how="left")
    else:
        out["week_open_price"] = out["current_price"]
        out["week_close_price"] = out["current_price"]
        out["daily_mean_price"] = out["current_price"]
        out["daily_std_price"] = 0.0
        out["variety_count_max"] = 1.0

    out["week_close_price"] = out["week_close_price"].fillna(out["current_price"]).astype(float)
    out["week_open_price"] = out["week_open_price"].fillna(out["current_price"]).astype(float)
    out["daily_mean_price"] = out["daily_mean_price"].fillna(out["current_price"]).astype(float)
    out["daily_std_price"] = out["daily_std_price"].fillna(0.0).astype(float)
    out["variety_count_max"] = out["variety_count_max"].fillna(1.0).astype(float)

    out["close_to_modal_pct"] = _safe_ratio(out["week_close_price"] - out["current_price"], out["current_price"], default=0.0)
    out["intra_week_slope_pct"] = _safe_ratio(out["week_close_price"] - out["week_open_price"], out["week_open_price"], default=0.0)
    out["close_to_lag1_pct"] = _safe_ratio(out["week_close_price"] - out["lag_1"], out["lag_1"], default=0.0)
    out["close_to_mean4_pct"] = _safe_ratio(out["week_close_price"] - out["rolling_mean_4_curr"], out["rolling_mean_4_curr"], default=0.0)
    out["close_to_mean8_pct"] = _safe_ratio(out["week_close_price"] - out["rolling_mean_8_curr"], out["rolling_mean_8_curr"], default=0.0)
    out["intra_daily_cv"] = _safe_ratio(out["daily_std_price"], out["daily_mean_price"], default=0.0)

    # 2. Cross-market statewide weekly price context (strictly <= Week_Start)
    state_wk = (
        out.groupby(["Commodity", "Week_Start"], as_index=False)
        .agg(
            state_crop_median=("current_price", "median"),
            state_crop_close_median=("week_close_price", "median"),
            state_reporting_markets=("Market", "nunique"),
        )
        .sort_values(["Commodity", "Week_Start"])
    )
    state_wk["state_lag1_median"] = state_wk.groupby("Commodity")["state_crop_median"].shift(1)
    state_wk["state_momentum_1w"] = _safe_ratio(
        state_wk["state_crop_median"] - state_wk["state_lag1_median"],
        state_wk["state_lag1_median"],
        default=0.0,
    )
    state_wk["state_close_momentum_1w"] = _safe_ratio(
        state_wk["state_crop_close_median"] - state_wk["state_lag1_median"],
        state_wk["state_lag1_median"],
        default=0.0,
    )

    out = out.merge(
        state_wk[
            [
                "Commodity",
                "Week_Start",
                "state_crop_median",
                "state_crop_close_median",
                "state_reporting_markets",
                "state_momentum_1w",
                "state_close_momentum_1w",
            ]
        ],
        on=["Commodity", "Week_Start"],
        how="left",
    )
    out["ratio_to_state_median"] = _safe_ratio(out["current_price"], out["state_crop_median"], default=1.0)
    out["close_to_state_close"] = _safe_ratio(out["week_close_price"], out["state_crop_close_median"], default=1.0)
    out["state_momentum_1w"] = out["state_momentum_1w"].fillna(0.0).astype(float)
    out["state_close_momentum_1w"] = out["state_close_momentum_1w"].fillna(0.0).astype(float)
    out["state_reporting_markets"] = out["state_reporting_markets"].fillna(1.0).astype(float)

    for col in ENRICHED_EXTRA_NUMERIC_COLUMNS:
        out[col] = out[col].replace([np.inf, -np.inf], np.nan).fillna(0.0).astype(float)

    return out
