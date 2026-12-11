"""
Shared strictly-causal feature builder for FARMlink AI V6.0 Crop Price Prediction.
Ensures zero training-serving skew and zero future data leakage.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

NUMERIC_FEATURE_COLUMNS = [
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
    Given all weekly observations for a single (Commodity, Market) sorted by Week_Start,
    construct origin-safe features at each Week_Start t using ONLY rows <= t.
    """
    g = group.sort_values("Week_Start").reset_index(drop=True).copy()
    prices = g["Weekly_Modal_Price"].astype(float)

    g["current_price"] = prices

    # Ensure standard lag columns exist cleanly even when called directly from weekly data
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

    # Origin-inclusive rolling stats strictly <= t
    g["rolling_mean_4_curr"] = prices.rolling(window=4, min_periods=1).mean()
    g["rolling_mean_8_curr"] = prices.rolling(window=8, min_periods=1).mean()
    g["rolling_std_4_curr"] = prices.rolling(window=4, min_periods=2).std().fillna(0.0)

    # Multi-horizon momentum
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

    # Strictly causal expanding median up to origin t
    g["expanding_market_median"] = prices.expanding(min_periods=1).median()
    g["ratio_to_expanding_median"] = _safe_ratio(prices, g["expanding_market_median"], default=1.0)

    # Strictly causal prior-year same-month historical average (excludes current year so zero within-month future leak)
    months = g["Week_Start"].dt.month
    if "month" not in g.columns:
        g["month"] = months
    if "week_of_year" not in g.columns:
        g["week_of_year"] = g["Week_Start"].dt.isocalendar().week.astype(int)

    # Expanding same-month mean using strictly prior observations shifted by 1 within each calendar month
    g["_cal_month"] = months
    seasonal_prior = (
        g.groupby("_cal_month")["Weekly_Modal_Price"]
        .transform(lambda s: s.shift(1).expanding(min_periods=1).mean())
    )
    g["seasonal_month_prior_mean"] = seasonal_prior.fillna(g["expanding_market_median"]).astype(float)
    g["ratio_to_seasonal_month"] = _safe_ratio(prices, g["seasonal_month_prior_mean"], default=1.0)

    # Nearest historical observation ~52 weeks earlier (between 315 and 415 calendar days ago)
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
        # Scan window [left, idx) for observation closest to 364 days prior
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

    # Cyclical calendar encodings at origin Week_Start
    g["sin_month"] = np.sin(2.0 * np.pi * g["month"].astype(float) / 12.0)
    g["cos_month"] = np.cos(2.0 * np.pi * g["month"].astype(float) / 12.0)
    g["sin_week"] = np.sin(2.0 * np.pi * g["week_of_year"].astype(float) / 52.0)
    g["cos_week"] = np.cos(2.0 * np.pi * g["week_of_year"].astype(float) / 52.0)

    g.drop(columns=["_cal_month"], inplace=True)
    return g


def build_feature_dataframe(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["Week_Start"] = pd.to_datetime(df["Week_Start"])
    if "target_date" in df.columns:
        df["target_date"] = pd.to_datetime(df["target_date"])

    groups = [
        build_causal_market_frame(grp)
        for (_, _), grp in df.groupby(["Commodity", "Market"], sort=False)
    ]
    out = pd.concat(groups, ignore_index=True)
    return out
