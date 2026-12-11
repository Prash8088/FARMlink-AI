import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { pricePredictionService } from '../../services/pricePredictionService';
import { formatCurrency } from '../../utils/formatters';
import {
  TrendingUp,
  TrendingDown,
  Minus,
  BarChart3,
  AlertTriangle,
  ArrowRight,
  Cpu,
  MapPin,
  RefreshCw,
  ShieldCheck
} from 'lucide-react';

const RELIABILITY_STYLES = {
  High: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Moderate: 'bg-amber-100 text-amber-800 border-amber-200',
  Low: 'bg-rose-100 text-rose-800 border-rose-200'
};

export const AiPricePredictionWidget = () => {
  const [marketsCatalog, setMarketsCatalog] = useState([]);
  const [selectedCrop, setSelectedCrop] = useState('Tomato');
  const [selectedDistrict, setSelectedDistrict] = useState('');
  const [selectedMarket, setSelectedMarket] = useState('');
  const [prediction, setPrediction] = useState(null);
  const [loadingMarkets, setLoadingMarkets] = useState(true);
  const [loadingPred, setLoadingPred] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const loadCatalog = async () => {
      try {
        setLoadingMarkets(true);
        const res = await pricePredictionService.getMarkets();
        if (active && res.success && res.data?.markets) {
          setMarketsCatalog(res.data.markets);
        }
      } catch (err) {
        if (active) {
          setError(err.response?.data?.message || 'AI Price Prediction service unavailable.');
        }
      } finally {
        if (active) setLoadingMarkets(false);
      }
    };
    loadCatalog();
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

  // Keep valid selection whenever crop or district changes
  useEffect(() => {
    if (cropMarkets.length === 0) return;
    if (!selectedDistrict || !districtOptions.includes(selectedDistrict)) {
      const topEntry = [...cropMarkets].sort((a, b) => (b.observations || 0) - (a.observations || 0))[0];
      setSelectedDistrict(topEntry.district);
      setSelectedMarket(topEntry.market);
      return;
    }
    const validMarkets = cropMarkets.filter((m) => m.district === selectedDistrict).map((m) => m.market);
    if (!validMarkets.includes(selectedMarket)) {
      setSelectedMarket(validMarkets[0] || '');
    }
  }, [selectedCrop, selectedDistrict, cropMarkets, districtOptions, selectedMarket]);

  const fetchPrediction = useCallback(async () => {
    if (!selectedCrop || !selectedMarket) return;
    try {
      setLoadingPred(true);
      setError('');
      const res = await pricePredictionService.predictPrice({
        crop: selectedCrop,
        market: selectedMarket,
        district: selectedDistrict,
        horizonDays: 7
      });
      if (res.success && res.data) {
        setPrediction(res.data);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to generate crop price prediction.');
      setPrediction(null);
    } finally {
      setLoadingPred(false);
    }
  }, [selectedCrop, selectedMarket, selectedDistrict]);

  useEffect(() => {
    if (selectedMarket) {
      fetchPrediction();
    }
  }, [selectedMarket, fetchPrediction]);

  const trendBadge = () => {
    if (!prediction) return null;
    if (prediction.trendDirection === 'UP') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
          <TrendingUp className="w-3.5 h-3.5" />
          +{prediction.expectedChangePct}% Expected
        </span>
      );
    }
    if (prediction.trendDirection === 'DOWN') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
          <TrendingDown className="w-3.5 h-3.5" />
          {prediction.expectedChangePct}% Expected
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
        <Minus className="w-3.5 h-3.5" />
        Stable ({prediction.expectedChangePct >= 0 ? '+' : ''}{prediction.expectedChangePct}%)
      </span>
    );
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold uppercase tracking-wider mb-1">
            <Cpu className="w-3 h-3" />
            <span>ML Crop Price Forecast • V6.0 (Karnataka Mandis)</span>
          </div>
          <h3 className="text-base font-extrabold text-slate-900">
            AI Mandi Price Prediction (Advisory)
          </h3>
        </div>
        <Link
          to="/dashboard/farmer/price-prediction"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors self-start sm:self-auto"
        >
          <BarChart3 className="w-3.5 h-3.5" />
          <span>Full Analytics & Market Compare</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Filters Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Crop</label>
          <select
            value={selectedCrop}
            onChange={(e) => {
              setSelectedCrop(e.target.value);
              setSelectedDistrict('');
              setSelectedMarket('');
            }}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <option value="Tomato">Tomato</option>
            <option value="Onion">Onion</option>
            <option value="Potato">Potato</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">District (Karnataka)</label>
          <select
            value={selectedDistrict}
            onChange={(e) => setSelectedDistrict(e.target.value)}
            disabled={loadingMarkets || districtOptions.length === 0}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            {districtOptions.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Mandi Market</label>
          <div className="flex gap-2">
            <select
              value={selectedMarket}
              onChange={(e) => setSelectedMarket(e.target.value)}
              disabled={loadingMarkets || marketOptions.length === 0}
              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {marketOptions.map((m) => (
                <option key={m.market} value={m.market}>{m.market}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={fetchPrediction}
              disabled={loadingPred || !selectedMarket}
              title="Refresh prediction"
              className="px-2.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingPred ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Loading / Error / Result States */}
      {error && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {(loadingMarkets || loadingPred) && !error && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 animate-pulse">
          <div className="h-24 bg-slate-100 rounded-2xl" />
          <div className="h-24 bg-slate-100 rounded-2xl" />
          <div className="h-24 bg-slate-100 rounded-2xl" />
        </div>
      )}

      {!loadingPred && prediction && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">
                Latest Observed Modal Price
              </span>
              <span className="text-xl font-extrabold text-slate-900 mt-1 block">
                {formatCurrency(prediction.lastObservedPrice)}
                <span className="text-[11px] font-semibold text-slate-500 ml-1">/ qtl*</span>
              </span>
              <span className="text-[11px] text-slate-500 mt-1 block">
                Week of {prediction.lastObservationDate}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase text-emerald-800">
                  Predicted Next Price
                </span>
                {trendBadge()}
              </div>
              <span className="text-xl font-extrabold text-emerald-900 mt-1 block">
                {formatCurrency(prediction.predictedPrice)}
                <span className="text-[11px] font-semibold text-emerald-700 ml-1">/ qtl*</span>
              </span>
              <span className="text-[11px] text-emerald-800 mt-1 block">
                80% Range: {formatCurrency(prediction.lowerEstimate)} – {formatCurrency(prediction.upperEstimate)}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase text-slate-500">Reliability</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    RELIABILITY_STYLES[prediction.reliabilityCategory] || RELIABILITY_STYLES.Moderate
                  }`}
                >
                  {prediction.reliabilityCategory}
                </span>
              </div>
              <div className="mt-1.5 text-[11px] text-slate-700 font-medium">
                <MapPin className="w-3 h-3 inline mr-1 text-emerald-600" />
                {prediction.market} ({prediction.district})
              </div>
              <div className="text-[10px] text-slate-500 mt-1 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-slate-400 shrink-0" />
                <span>{prediction.modelVersion} • {prediction.horizonLabel}</span>
              </div>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-amber-50/80 border border-amber-200/80 text-[11px] text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong>Data Freshness & Advisory Notice:</strong> {prediction.dataFreshnessWarning}{' '}
              *AGMARKNET wholesale rates are conventionally ₹/quintal (100 kg; unit not explicitly stored in source Parquet schema).
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
