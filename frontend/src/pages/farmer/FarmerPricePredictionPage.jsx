import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { pricePredictionService } from '../../services/pricePredictionService';
import { PriceForecastChart } from '../../components/pricePrediction/PriceForecastChart';
import { calculateGrossRevenueComparison } from '../../utils/revenueEstimator';
import { formatCurrency } from '../../utils/formatters';
import {
  TrendingUp,
  TrendingDown,
  Minus,
  AlertTriangle,
  Info,
  Calculator,
  Scale,
  Cpu,
  MapPin,
  Calendar,
  RefreshCw,
  CheckCircle2,
  ShieldAlert,
  BarChart3
} from 'lucide-react';

const RELIABILITY_BADGES = {
  High: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Moderate: 'bg-amber-100 text-amber-800 border-amber-200',
  Low: 'bg-rose-100 text-rose-800 border-rose-200'
};

export const FarmerPricePredictionPage = () => {
  const [marketsCatalog, setMarketsCatalog] = useState([]);
  const [supportedHorizons, setSupportedHorizons] = useState({});
  const [metricsData, setMetricsData] = useState(null);

  const [selectedCrop, setSelectedCrop] = useState('Tomato');
  const [selectedDistrict, setSelectedDistrict] = useState('');
  const [selectedMarket, setSelectedMarket] = useState('');
  const [horizonDays, setHorizonDays] = useState(7);
  const [historyLimit, setHistoryLimit] = useState(52);

  const [prediction, setPrediction] = useState(null);
  const [history, setHistory] = useState([]);
  const [comparison, setComparison] = useState(null);

  const [loadingInit, setLoadingInit] = useState(true);
  const [loadingForecast, setLoadingForecast] = useState(false);
  const [loadingCompare, setLoadingCompare] = useState(false);
  const [error, setError] = useState('');
  const [showModelDetails, setShowModelDetails] = useState(false);

  // Farmer revenue estimator state (requires explicit unit confirmation)
  const [harvestQty, setHarvestQty] = useState('20');
  const [harvestUnit, setHarvestUnit] = useState('quintal');
  const [unitConfirmed, setUnitConfirmed] = useState(false);

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      try {
        setLoadingInit(true);
        const [mktRes, metRes] = await Promise.all([
          pricePredictionService.getMarkets(),
          pricePredictionService.getMetrics().catch(() => null)
        ]);
        if (!active) return;

        if (mktRes.success && mktRes.data) {
          setMarketsCatalog(mktRes.data.markets || []);
          setSupportedHorizons(mktRes.data.supportedHorizons || {});
        }
        if (metRes?.success && metRes.data) {
          setMetricsData(metRes.data);
        }
      } catch (err) {
        if (active) {
          setError(err.response?.data?.message || 'Unable to load crop price prediction service.');
        }
      } finally {
        if (active) setLoadingInit(false);
      }
    };
    loadInitial();
    return () => {
      active = false;
    };
  }, []);

  const cropMarkets = useMemo(
    () => marketsCatalog.filter((m) => m.crop === selectedCrop),
    [marketsCatalog, selectedCrop]
  );

  const districtOptions = useMemo(
    () => Array.from(new Set(cropMarkets.map((m) => m.district))).sort(),
    [cropMarkets]
  );

  const marketOptions = useMemo(() => {
    const filtered = selectedDistrict
      ? cropMarkets.filter((m) => m.district === selectedDistrict)
      : cropMarkets;
    return filtered.sort((a, b) => (b.observations || 0) - (a.observations || 0));
  }, [cropMarkets, selectedDistrict]);

  useEffect(() => {
    if (cropMarkets.length === 0) return;
    if (!selectedDistrict || !districtOptions.includes(selectedDistrict)) {
      const best = [...cropMarkets].sort((a, b) => (b.observations || 0) - (a.observations || 0))[0];
      setSelectedDistrict(best.district);
      setSelectedMarket(best.market);
      return;
    }
    const validMarkets = cropMarkets.filter((m) => m.district === selectedDistrict).map((m) => m.market);
    if (!validMarkets.includes(selectedMarket)) {
      setSelectedMarket(validMarkets[0] || '');
    }
  }, [selectedCrop, selectedDistrict, cropMarkets, districtOptions, selectedMarket]);

  const loadForecastAndHistory = useCallback(async () => {
    if (!selectedCrop || !selectedMarket) return;
    try {
      setLoadingForecast(true);
      setError('');
      const [predRes, histRes] = await Promise.all([
        pricePredictionService.predictPrice({
          crop: selectedCrop,
          market: selectedMarket,
          district: selectedDistrict,
          horizonDays
        }),
        pricePredictionService.getHistory({
          crop: selectedCrop,
          market: selectedMarket,
          district: selectedDistrict,
          limit: historyLimit
        })
      ]);
      if (predRes.success) setPrediction(predRes.data);
      if (histRes.success) setHistory(histRes.data?.records || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to generate prediction for selected market.');
      setPrediction(null);
    } finally {
      setLoadingForecast(false);
    }
  }, [selectedCrop, selectedMarket, selectedDistrict, horizonDays, historyLimit]);

  const loadMarketComparison = useCallback(async () => {
    if (!selectedCrop) return;
    try {
      setLoadingCompare(true);
      const res = await pricePredictionService.compareMarkets({
        crop: selectedCrop,
        horizonDays,
        limit: 25
      });
      if (res.success) setComparison(res.data);
    } catch (err) {
      console.warn('Market comparison load failed:', err.message);
      setComparison(null);
    } finally {
      setLoadingCompare(false);
    }
  }, [selectedCrop, horizonDays]);

  useEffect(() => {
    if (selectedMarket) {
      loadForecastAndHistory();
    }
  }, [selectedMarket, horizonDays, historyLimit, loadForecastAndHistory]);

  useEffect(() => {
    if (selectedCrop && !loadingInit) {
      loadMarketComparison();
    }
  }, [selectedCrop, horizonDays, loadingInit, loadMarketComparison]);

  const availableHorizonOptions = useMemo(() => {
    const opts = [{ days: 7, label: 'Next Observed Market Week (~7–9d avg)', supported: true }];
    [2, 3].forEach((step) => {
      const meta = supportedHorizons[String(step)];
      if (meta) {
        opts.push({
          days: meta.nominalDays,
          label: `${meta.nominalDays} Days Nominal (${step} market weeks)`,
          supported: Boolean(meta.supported)
        });
      }
    });
    return opts;
  }, [supportedHorizons]);

  const revenueCalc = useMemo(() => {
    if (!prediction) return { ready: false, reason: 'Select a crop and market first.' };
    return calculateGrossRevenueComparison({
      quantity: harvestQty,
      quantityUnit: harvestUnit,
      unitConfirmed,
      currentPricePerQuintal: prediction.lastObservedPrice,
      predictedPricePerQuintal: prediction.predictedPrice,
      lowerPricePerQuintal: prediction.lowerEstimate,
      upperPricePerQuintal: prediction.upperEstimate
    });
  }, [prediction, harvestQty, harvestUnit, unitConfirmed]);

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-bold uppercase tracking-wider mb-3">
              <Cpu className="w-3.5 h-3.5" />
              <span>FARMlink AI V6.0 • Predictive Crop Pricing Engine</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Karnataka Mandi Price Analytics & ML Forecasts
            </h1>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              Historical AGMARKNET wholesale price trends paired with per-crop{' '}
              <span className="text-emerald-300 font-semibold">HistGradientBoosting + Conformal Quantile</span>{' '}
              forecasts for Tomato, Onion, and Potato across Karnataka markets. Advisory estimates never modify your listing prices automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowModelDetails((prev) => !prev)}
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs font-bold inline-flex items-center gap-2 self-start lg:self-auto transition-colors"
          >
            <BarChart3 className="w-4 h-4 text-emerald-300" />
            <span>{showModelDetails ? 'Hide Model Benchmarks' : 'View Model Accuracy & Methodology'}</span>
          </button>
        </div>
      </div>

      {/* Collapsible Model Methodology & Benchmark Drawer */}
      {showModelDetails && metricsData && (
        <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Chronological Validation & Benchmark Metrics (2002–2025)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {metricsData.algorithm} • Split: Train ({metricsData.datasetDateRange?.trainStart} to{' '}
                {metricsData.datasetDateRange?.trainTargetEnd}) → Val (to {metricsData.datasetDateRange?.valTargetEnd}) → Held-Out Test (from {metricsData.datasetDateRange?.testStart})
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold">
              {metricsData.sampleCounts?.supervisedFeatureRows?.toLocaleString('en-IN')} Training/Eval Rows
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <th className="py-2 pr-4">Crop</th>
                  <th className="py-2 pr-4">Test Samples</th>
                  <th className="py-2 pr-4">Model MAE</th>
                  <th className="py-2 pr-4">Naive MAE</th>
                  <th className="py-2 pr-4">Model RMSE</th>
                  <th className="py-2 pr-4">Naive RMSE</th>
                  <th className="py-2 pr-4">Model R²</th>
                  <th className="py-2 pr-4">SMAPE</th>
                  <th className="py-2 pr-4">80% Interval Cov.</th>
                  <th className="py-2">Dir. Acc / F1</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {Object.entries(metricsData.cropMetrics || {}).map(([crop, cm]) => (
                  <tr key={crop} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-4 font-bold text-slate-900">{crop}</td>
                    <td className="py-2.5 pr-4">{cm.testSamples?.toLocaleString('en-IN')}</td>
                    <td className="py-2.5 pr-4 font-semibold text-emerald-700">₹{cm.testMetrics?.mae}</td>
                    <td className="py-2.5 pr-4 text-slate-500">₹{cm.naiveBaselineTest?.mae}</td>
                    <td className="py-2.5 pr-4 font-semibold text-emerald-700">₹{cm.testMetrics?.rmse}</td>
                    <td className="py-2.5 pr-4 text-slate-500">₹{cm.naiveBaselineTest?.rmse}</td>
                    <td className="py-2.5 pr-4 font-bold text-slate-800">{cm.testMetrics?.r2}</td>
                    <td className="py-2.5 pr-4">{cm.testMetrics?.smape}%</td>
                    <td className="py-2.5 pr-4 font-semibold text-indigo-700">{cm.testIntervalCoveragePct}%</td>
                    <td className="py-2.5 font-semibold text-slate-700">
                      {cm.directionalMetricsTest?.binaryRiseDefault050
                        ? `${Math.round(cm.directionalMetricsTest.binaryRiseDefault050.accuracy * 1000) / 10}% / F1 ${(cm.directionalMetricsTest.binaryRiseF1Tuned?.f1 ?? 0).toFixed(2)}`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1">
            <p>
              <strong>Provenance & Limitations:</strong> {metricsData.datasetProvenance?.sourceName} ({metricsData.datasetProvenance?.originalProvider}).{' '}
              Cleaned daily Karnataka records end on <strong>{metricsData.datasetDateRange?.cleanedDailyLastDate}</strong>; high-volume 49-market weekly series ends on{' '}
              <strong>{metricsData.datasetDateRange?.weeklyHighVolumeLastDate}</strong>.
            </p>
            <p>
              Dataset contains no arrivals quantity/volume column, so weekly aggregates are unweighted median modal prices. Suspected historical outliers remain flagged for audit transparency.
            </p>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1.5">Crop</label>
            <select
              value={selectedCrop}
              onChange={(e) => {
                setSelectedCrop(e.target.value);
                setSelectedDistrict('');
                setSelectedMarket('');
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="Tomato">Tomato</option>
              <option value="Onion">Onion</option>
              <option value="Potato">Potato</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1.5">District</label>
            <select
              value={selectedDistrict}
              onChange={(e) => setSelectedDistrict(e.target.value)}
              disabled={loadingInit}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {districtOptions.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1.5">Mandi Market</label>
            <select
              value={selectedMarket}
              onChange={(e) => setSelectedMarket(e.target.value)}
              disabled={loadingInit}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {marketOptions.map((m) => (
                <option key={m.market} value={m.market}>{m.market}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1.5">Forecast Horizon</label>
            <select
              value={horizonDays}
              onChange={(e) => setHorizonDays(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {availableHorizonOptions.map((opt) => (
                <option key={opt.days} value={opt.days} disabled={!opt.supported}>
                  {opt.label}{!opt.supported ? ' (Insufficient accuracy)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1.5">History Window</label>
            <div className="flex gap-2">
              <select
                value={historyLimit}
                onChange={(e) => setHistoryLimit(Number(e.target.value))}
                className="flex-1 px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value={26}>Last 26 Weeks (~6M)</option>
                <option value={52}>Last 52 Weeks (1Y)</option>
                <option value={104}>Last 104 Weeks (2Y)</option>
                <option value={260}>Last 260 Weeks (5Y)</option>
              </select>
              <button
                type="button"
                onClick={loadForecastAndHistory}
                disabled={loadingForecast || !selectedMarket}
                className="px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
                title="Refresh forecast"
              >
                <RefreshCw className={`w-4 h-4 ${loadingForecast ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Prediction KPIs & Freshness Warning */}
      {loadingForecast || loadingInit ? (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-5 animate-pulse">
          <div className="h-32 bg-slate-200/70 rounded-3xl" />
          <div className="h-32 bg-slate-200/70 rounded-3xl" />
          <div className="h-32 bg-slate-200/70 rounded-3xl" />
          <div className="h-32 bg-slate-200/70 rounded-3xl" />
        </div>
      ) : (
        prediction && (
          <>
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p>
                  <strong>Data Freshness Warning:</strong> {prediction.dataFreshnessWarning}
                </p>
                <p className="text-[11px] text-amber-800">
                  <strong>Horizon Clarity:</strong> {prediction.horizonLabel}. Historical reporting gaps vary across mandis; this represents the next expected reported market week (~{prediction.expectedObservationGapDays} days avg), not a guaranteed fixed-calendar future spot price.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs">
                <span className="text-[10px] font-bold uppercase text-slate-500">Last Observed Modal Price</span>
                <div className="text-2xl font-extrabold text-slate-900 mt-2">
                  {formatCurrency(prediction.lastObservedPrice)}
                  <span className="text-xs font-semibold text-slate-500 ml-1">/ qtl*</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-2 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <span>Week of {prediction.lastObservationDate}</span>
                </div>
              </div>

              <div className="bg-emerald-50/70 rounded-3xl border border-emerald-200 p-5 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase text-emerald-800">Predicted Next Price</span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      prediction.trendDirection === 'UP'
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        : prediction.trendDirection === 'DOWN'
                          ? 'bg-rose-100 text-rose-800 border-rose-300'
                          : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    {prediction.trendDirection === 'UP' && <TrendingUp className="w-3 h-3" />}
                    {prediction.trendDirection === 'DOWN' && <TrendingDown className="w-3 h-3" />}
                    {prediction.trendDirection === 'STABLE' && <Minus className="w-3 h-3" />}
                    {prediction.expectedChangePct >= 0 ? '+' : ''}{prediction.expectedChangePct}%
                  </span>
                </div>
                <div className="text-2xl font-extrabold text-emerald-950 mt-2">
                  {formatCurrency(prediction.predictedPrice)}
                  <span className="text-xs font-semibold text-emerald-700 ml-1">/ qtl*</span>
                </div>
                <div className="text-[11px] text-emerald-800 mt-2">
                  Expected Delta: {prediction.expectedChangeAmount >= 0 ? '+' : ''}
                  {formatCurrency(prediction.expectedChangeAmount)}
                </div>
              </div>

              <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs">
                <span className="text-[10px] font-bold uppercase text-slate-500">
                  80% Empirical Forecast Band
                </span>
                <div className="text-lg font-extrabold text-slate-900 mt-2">
                  {formatCurrency(prediction.lowerEstimate)} – {formatCurrency(prediction.upperEstimate)}
                </div>
                <p className="text-[11px] text-slate-500 mt-2 leading-snug">
                  {prediction.uncertaintyNote}
                </p>
              </div>

              <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase text-slate-500">Forecast Reliability</span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      RELIABILITY_BADGES[prediction.reliabilityCategory] || RELIABILITY_BADGES.Moderate
                    }`}
                  >
                    {prediction.reliabilityCategory}
                  </span>
                </div>
                <div className="text-xs font-bold text-slate-800 mt-2 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{prediction.market}, {prediction.district}</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5 leading-snug">
                  {prediction.reliabilityReasons?.[0]}
                </p>
              </div>
            </div>
          </>
        )
      )}

      {/* Main Chart + Revenue Estimator Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Historical vs Predicted Chart */}
        <div className="lg:col-span-2 bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Historical Modal Prices vs. Single-Step ML Forecast
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {selectedCrop} in {selectedMarket} ({selectedDistrict}) • Solid green = observed weekly median; dashed amber = ML forecast + 80% error interval
              </p>
            </div>
          </div>

          <PriceForecastChart history={history} prediction={prediction} />

          {prediction && (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600 space-y-2">
              <div className="flex items-center gap-1.5 font-bold text-slate-800">
                <Info className="w-4 h-4 text-indigo-600" />
                <span>How This Prediction Is Generated</span>
              </div>
              <p className="leading-relaxed">
                Uses a strictly causal per-crop <strong className="text-slate-800">HistGradientBoostingRegressor (L1 Median + Spatial/Daily Context)</strong> trained on Karnataka AGMARKNET history using 1- to 8-week lags, intra-week closing slope ({prediction.supportingStats?.intraWeekSlopePct >= 0 ? '+' : ''}{prediction.supportingStats?.intraWeekSlopePct}%, week close ₹{prediction.supportingStats?.weekClosePrice}), statewide mandi spread ({prediction.supportingStats?.stateSpreadRatioPct >= 0 ? '+' : ''}{prediction.supportingStats?.stateSpreadRatioPct}%), volatility CV ({prediction.supportingStats?.volatility4WeeksCvPct}%), prior-year seasonal baseline (₹{prediction.supportingStats?.seasonalSameMonthMean}), and conformal quantile error calibration ({prediction.empiricalTestCoveragePct}% empirical 2022–2025 coverage).
                {prediction.directionConfidence?.riseProbabilityPct != null && (
                  <> Directional rise classifier probability: <strong className="text-slate-800">{prediction.directionConfidence.riseProbabilityPct}%</strong>.</>
                )}
              </p>
              <ul className="list-disc pl-5 text-[11px] text-slate-500 space-y-0.5">
                {(prediction.reliabilityReasons || []).map((reason, idx) => (
                  <li key={idx}>{reason}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Farmer Gross Revenue Estimation Calculator */}
        <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-emerald-100 text-emerald-700">
                <Calculator className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-slate-900">Gross Revenue Estimator</h2>
                <p className="text-[11px] text-slate-500">Compare current vs. predicted lot value</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                  Expected Quantity
                </label>
                <input
                  type="number"
                  min="0.1"
                  step="0.5"
                  value={harvestQty}
                  onChange={(e) => setHarvestQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                  Quantity Unit
                </label>
                <select
                  value={harvestUnit}
                  onChange={(e) => setHarvestUnit(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="quintal">Quintals (100 kg)</option>
                  <option value="kg">Kilograms (kg)</option>
                  <option value="ton">Metric Tons (10 qtl)</option>
                </select>
              </div>
            </div>

            {/* Mandatory Unit Confirmation Gate */}
            <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer text-[11px] text-slate-700">
              <input
                type="checkbox"
                checked={unitConfirmed}
                onChange={(e) => setUnitConfirmed(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>
                <strong>Confirm Price Unit:</strong> Source dataset omits a unit column; AGMARKNET prices are conventionally <strong>INR per Quintal (100 kg)</strong>. Check to confirm unit alignment before computing gross estimates.
              </span>
            </label>

            {!revenueCalc.ready ? (
              <div className="p-4 rounded-2xl bg-slate-50 border border-dashed border-slate-300 text-xs text-slate-500 text-center">
                {revenueCalc.reason}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">
                    Gross Value @ Latest Price ({revenueCalc.quantityInQuintals} qtl)
                  </span>
                  <span className="text-lg font-extrabold text-slate-900">
                    {formatCurrency(revenueCalc.currentGrossRevenue)}
                  </span>
                </div>

                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
                  <span className="text-[10px] font-bold uppercase text-emerald-800 block">
                    Gross Value @ Predicted Price
                  </span>
                  <span className="text-lg font-extrabold text-emerald-950">
                    {formatCurrency(revenueCalc.predictedGrossRevenue)}
                  </span>
                  {revenueCalc.lowerGrossRevenue != null && (
                    <span className="block text-[11px] text-emerald-800 mt-0.5">
                      80% Range: {formatCurrency(revenueCalc.lowerGrossRevenue)} – {formatCurrency(revenueCalc.upperGrossRevenue)}
                    </span>
                  )}
                </div>

                <div className="p-3.5 rounded-2xl bg-white border border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-600">Projected Gross Difference</span>
                  <span
                    className={`text-sm font-extrabold ${
                      revenueCalc.revenueDifference >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {revenueCalc.revenueDifference >= 0 ? '+' : ''}
                    {formatCurrency(revenueCalc.revenueDifference)} ({revenueCalc.revenueDifferencePct >= 0 ? '+' : ''}
                    {revenueCalc.revenueDifferencePct}%)
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="p-3 rounded-2xl bg-amber-50/80 border border-amber-200 text-[11px] text-amber-900 leading-relaxed">
            <strong>Disclaimer:</strong> Gross estimate ONLY. Does <strong>not</strong> deduct freight transport, APMC/mandi commission, weighment, packaging, storage, or spoilage expenses.
          </div>
        </div>
      </div>

      {/* Karnataka Market Comparison Table */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Scale className="w-4 h-4 text-emerald-600" />
              <span>Karnataka Mandi Market Comparison — {selectedCrop}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Compares latest historical modal rate and ML next-week estimate across supervised Karnataka mandis. Crop median benchmark:{' '}
              <strong>{comparison ? formatCurrency(comparison.cropLatestMedianPrice) : '—'} / qtl*</strong>
            </p>
          </div>
        </div>

        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-[11px] text-slate-700 flex items-start gap-2">
          <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
          <span>
            {comparison?.advisoryNotice ||
              'Highest quoted mandi price does not automatically mean highest net farm profit because transport distance, mandi fees, and arrivals volume are excluded.'}
          </span>
        </div>

        {loadingCompare ? (
          <div className="h-44 bg-slate-100 rounded-2xl animate-pulse" />
        ) : !comparison?.markets?.length ? (
          <div className="p-8 text-center text-xs text-slate-400">
            No market comparison data available for {selectedCrop}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[10px] uppercase text-slate-500">
                  <th className="py-2.5 pr-4">Mandi Market</th>
                  <th className="py-2.5 pr-4">District</th>
                  <th className="py-2.5 pr-4">Last Observed</th>
                  <th className="py-2.5 pr-4">Latest Rate</th>
                  <th className="py-2.5 pr-4">vs Crop Median</th>
                  <th className="py-2.5 pr-4">ML Forecast</th>
                  <th className="py-2.5 pr-4">80% Band</th>
                  <th className="py-2.5 pr-4">Avg Gap</th>
                  <th className="py-2.5">Reliability</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {comparison.markets.map((m) => {
                  const isSelected = m.market === selectedMarket;
                  return (
                    <tr
                      key={`${m.crop}-${m.market}`}
                      onClick={() => {
                        setSelectedDistrict(m.district);
                        setSelectedMarket(m.market);
                      }}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 pr-4 font-bold text-slate-900">
                        {m.market}
                        {isSelected && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 inline ml-1.5" />
                        )}
                      </td>
                      <td className="py-3 pr-4 text-slate-600">{m.district}</td>
                      <td className="py-3 pr-4 text-slate-500 font-mono text-[11px]">{m.lastObservationDate}</td>
                      <td className="py-3 pr-4 font-bold text-slate-900">
                        {formatCurrency(m.lastObservedPrice)}
                      </td>
                      <td
                        className={`py-3 pr-4 font-semibold ${
                          m.differenceFromCropMedian >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {m.differenceFromCropMedian >= 0 ? '+' : ''}
                        {formatCurrency(m.differenceFromCropMedian)} ({m.differenceFromCropMedianPct >= 0 ? '+' : ''}
                        {m.differenceFromCropMedianPct}%)
                      </td>
                      <td className="py-3 pr-4 font-extrabold text-emerald-800">
                        {m.predictedPrice != null ? formatCurrency(m.predictedPrice) : 'N/A'}
                      </td>
                      <td className="py-3 pr-4 text-slate-600 text-[11px]">
                        {m.lowerEstimate != null
                          ? `${formatCurrency(m.lowerEstimate)} – ${formatCurrency(m.upperEstimate)}`
                          : '—'}
                      </td>
                      <td className="py-3 pr-4 text-slate-600">
                        {m.meanTargetGapDays}d ({m.pctWeeklyConsecutive7d}% 7d)
                      </td>
                      <td className="py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            RELIABILITY_BADGES[m.reliabilityCategory] || RELIABILITY_BADGES.Moderate
                          }`}
                        >
                          {m.reliabilityCategory}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
