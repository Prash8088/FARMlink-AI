import React, { useState, useEffect, useCallback } from 'react';
import useAuth from '../../hooks/useAuth';
import { profitIntelligenceService } from '../../services/profitIntelligenceService';
import { ProfitOverviewCard } from '../../components/profitIntelligence/ProfitOverviewCard';
import { LogisticsRecommendation } from '../../components/profitIntelligence/LogisticsRecommendation';
import { MarketProfitComparison } from '../../components/profitIntelligence/MarketProfitComparison';
import { TransporterComparison } from '../../components/profitIntelligence/TransporterComparison';
import { ProfitCalculator } from '../../components/profitIntelligence/ProfitCalculator';
import { formatCurrency, formatDate } from '../../utils/formatters';
import {
  Cpu,
  SlidersHorizontal,
  History,
  Trash2,
  RefreshCw,
  AlertTriangle,
  Package
} from 'lucide-react';

const KARNATAKA_ORIGIN_DISTRICTS = [
  'Kolar',
  'Chickkaballapura',
  'Bangalore',
  'Mysore',
  'Hassan',
  'Mandya',
  'Tumkur',
  'Chikmagalur',
  'Chamrajnagar',
  'Davangere',
  'Shimoga',
  'Dharwad',
  'Belgaum',
  'Bellary',
  'Raichur',
  'Udupi'
];

export const FarmerProfitIntelligencePage = () => {
  const { user } = useAuth();

  // Optimization control inputs
  const [crop, setCrop] = useState('Tomato');
  const [quantity, setQuantity] = useState('25');
  const [quantityUnit, setQuantityUnit] = useState('quintal');
  const [pickupDistrict, setPickupDistrict] = useState(
    user?.state?.toLowerCase() === 'karnataka' && user?.district ? user.district : 'Kolar'
  );
  const [pickupState, setPickupState] = useState('Karnataka');
  const [horizonDays, setHorizonDays] = useState(7);
  const [requiredVehicleType, setRequiredVehicleType] = useState('Any');
  const [loadingExpense, setLoadingExpense] = useState('250');
  const [otherExpense, setOtherExpense] = useState('150');
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [saveOptimizeToHistory, setSaveOptimizeToHistory] = useState(false);

  // Farmer context (listings, orders)
  const [contextData, setContextData] = useState({ products: [], orders: [], transportRequests: [] });

  // API outputs
  const [optimization, setOptimization] = useState(null);
  const [marketComparison, setMarketComparison] = useState(null);
  const [transporterComparison, setTransporterComparison] = useState(null);
  const [historyLogs, setHistoryLogs] = useState([]);

  // Calculator state
  const [calcForm, setCalcForm] = useState({
    crop: 'Tomato',
    quantity: '25',
    quantityUnit: 'quintal',
    selectedMarket: '',
    sellingPrice: '1500',
    priceUnit: 'quintal',
    priceSource: 'ML_PREDICTED',
    priceUnitConfirmed: true,
    transportCost: '',
    transportCostSource: 'MANUAL_INPUT',
    loadingCost: '250',
    otherExpenses: '150',
    saveToHistory: false
  });
  const [calcResult, setCalcResult] = useState(null);
  const [calcError, setCalcError] = useState('');
  const [calculating, setCalculating] = useState(false);

  const [loadingOptimize, setLoadingOptimize] = useState(true);
  const [loadingTransporters, setLoadingTransporters] = useState(false);
  const [pageError, setPageError] = useState('');

  const loadHistory = useCallback(async () => {
    try {
      const res = await profitIntelligenceService.getHistory({ limit: 10 });
      if (res.success && res.data?.history) {
        setHistoryLogs(res.data.history);
      }
    } catch (err) {
      console.warn('Could not load profit history:', err.message);
    }
  }, []);

  const runFullIntelligence = useCallback(
    async (e) => {
      if (e) e.preventDefault();
      try {
        setLoadingOptimize(true);
        setPageError('');

        const payload = {
          crop,
          quantity: Number(quantity),
          quantityUnit,
          pickupLocation: { state: pickupState, district: pickupDistrict },
          horizonDays: Number(horizonDays),
          requiredVehicleType,
          loadingCost: Number(loadingExpense) || 0,
          otherExpenses: Number(otherExpense) || 0,
          ...(selectedOrderId ? { orderId: selectedOrderId } : {}),
          saveToHistory: saveOptimizeToHistory
        };

        const [optRes, cmpRes] = await Promise.all([
          profitIntelligenceService.optimize(payload),
          profitIntelligenceService.compareMarkets(payload)
        ]);

        if (optRes.success) {
          setOptimization(optRes.data);
          const best = optRes.data?.bestOption;
          if (best) {
            setCalcForm((prev) => ({
              ...prev,
              crop,
              quantity: String(quantity),
              quantityUnit,
              selectedMarket: best.market,
              sellingPrice: String(best.predictedPrice),
              priceUnit: 'quintal',
              priceSource: 'ML_PREDICTED',
              transportCost: String(best.transportExpense),
              transportCostSource: best.transportCostSource || 'ESTIMATED_V4_FREIGHT_MODEL',
              loadingCost: String(loadingExpense || 0),
              otherExpenses: String(otherExpense || 0)
            }));

            // Fetch transporter screening for winning corridor
            setLoadingTransporters(true);
            profitIntelligenceService
              .compareTransporters({
                quantity: Number(quantity),
                quantityUnit,
                origin: { state: pickupState, district: pickupDistrict },
                destination: { state: 'Karnataka', district: best.district, market: best.market },
                requiredVehicleType,
                ...(selectedOrderId ? { orderId: selectedOrderId } : {})
              })
              .then((tRes) => {
                if (tRes.success) setTransporterComparison(tRes.data);
              })
              .catch(() => {})
              .finally(() => setLoadingTransporters(false));
          }
        }
        if (cmpRes.success) {
          setMarketComparison(cmpRes.data);
        }
        if (saveOptimizeToHistory) {
          loadHistory();
        }
      } catch (err) {
        setPageError(err.response?.data?.message || 'Unable to run logistics & profit optimization.');
      } finally {
        setLoadingOptimize(false);
      }
    },
    [
      crop,
      quantity,
      quantityUnit,
      pickupState,
      pickupDistrict,
      horizonDays,
      requiredVehicleType,
      loadingExpense,
      otherExpense,
      selectedOrderId,
      saveOptimizeToHistory,
      loadHistory
    ]
  );

  useEffect(() => {
    profitIntelligenceService
      .getContext()
      .then((res) => {
        if (res.success && res.data) setContextData(res.data);
      })
      .catch(() => {});
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    runFullIntelligence();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleApplyContextProduct = (prod) => {
    const prodCrop = ['tomato', 'onion', 'potato'].includes(prod.cropName?.toLowerCase())
      ? prod.cropName.charAt(0).toUpperCase() + prod.cropName.slice(1).toLowerCase()
      : crop;
    setCrop(prodCrop);
    setQuantity(String(prod.quantity || 20));
    setQuantityUnit(prod.unit || 'quintal');
    if (prod.state?.toLowerCase() === 'karnataka' && prod.district) {
      setPickupDistrict(prod.district);
    }
    setCalcForm((prev) => ({
      ...prev,
      crop: prod.cropName,
      quantity: String(prod.quantity || 20),
      quantityUnit: prod.unit || 'quintal',
      sellingPrice: String(prod.pricePerUnit || prev.sellingPrice),
      priceUnit: prod.unit || 'quintal',
      priceSource: 'USER_CONFIRMED'
    }));
  };

  const handleSelectMarketRow = async (mkt) => {
    setCalcForm((prev) => ({
      ...prev,
      crop: mkt.crop,
      selectedMarket: mkt.market,
      sellingPrice: String(mkt.predictedPrice),
      priceUnit: 'quintal',
      priceSource: 'ML_PREDICTED',
      transportCost: String(mkt.transportCost),
      transportCostSource: mkt.transportCostType
    }));

    try {
      setLoadingTransporters(true);
      const tRes = await profitIntelligenceService.compareTransporters({
        quantity: Number(quantity),
        quantityUnit,
        origin: { state: pickupState, district: pickupDistrict },
        destination: { state: 'Karnataka', district: mkt.district, market: mkt.market },
        requiredVehicleType,
        ...(selectedOrderId ? { orderId: selectedOrderId } : {})
      });
      if (tRes.success) setTransporterComparison(tRes.data);
    } catch {
      // keep existing
    } finally {
      setLoadingTransporters(false);
    }
  };

  const handleSelectTransporter = (opt) => {
    setCalcForm((prev) => ({
      ...prev,
      transportCost: String(opt.totalCost),
      transportCostSource: opt.sourceType
    }));
  };

  const handleCalculateSubmit = async (e) => {
    e.preventDefault();
    try {
      setCalculating(true);
      setCalcError('');
      const res = await profitIntelligenceService.calculateProfit({
        ...calcForm,
        quantity: Number(calcForm.quantity),
        sellingPrice: Number(calcForm.sellingPrice),
        transportCost: calcForm.transportCost === '' ? null : Number(calcForm.transportCost),
        loadingCost: Number(calcForm.loadingCost) || 0,
        otherExpenses: Number(calcForm.otherExpenses) || 0,
        pickupLocation: { state: pickupState, district: pickupDistrict }
      });
      if (res.success && res.data?.calculation) {
        setCalcResult(res.data.calculation);
        if (calcForm.saveToHistory) loadHistory();
      }
    } catch (err) {
      setCalcError(err.response?.data?.message || 'Unable to calculate profit.');
      setCalcResult(null);
    } finally {
      setCalculating(false);
    }
  };

  const handleDeleteHistory = async (id) => {
    try {
      await profitIntelligenceService.deleteHistory(id);
      setHistoryLogs((prev) => prev.filter((item) => item._id !== id));
    } catch (err) {
      console.warn('Delete failed:', err.message);
    }
  };

  const activeOverview =
    calcResult ||
    (optimization?.bestOption
      ? {
          ...optimization.bestOption,
          normalizedQuantityQuintals: optimization.normalizedQuantityQuintals,
          sellingPricePerQuintal: optimization.bestOption.predictedPrice,
          hasCompleteExpenses: true,
          netMarginPct:
            optimization.bestOption.grossRevenue > 0
              ? Number(
                  (
                    (optimization.bestOption.estimatedNetProfit / optimization.bestOption.grossRevenue) *
                    100
                  ).toFixed(2)
                )
              : null,
          subtitle: `${optimization.bestOption.market} + ${optimization.bestOption.transporterName}`
        }
      : null);

  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-emerald-950 via-slate-900 to-teal-950 rounded-3xl p-6 sm:p-8 text-white shadow-md">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-bold uppercase tracking-wider mb-3">
            <Cpu className="w-3.5 h-3.5" />
            <span>FARMlink AI V7.0 • Smart Logistics & Profit Intelligence</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Market Profit Optimizer & Freight Decision Support
          </h1>
          <p className="mt-2 text-sm text-slate-300 leading-relaxed">
            Combines V6.1 mandi price forecasts with V4 route distances, vehicle payload constraints, and freight quotations to identify which market and carrier deliver the highest{' '}
            <strong className="text-emerald-300">estimated net profit</strong>—not just the highest headline price.
          </p>
        </div>
      </div>

      {/* Quick Pre-fill from Farmer's Active Listings */}
      {contextData.products?.length > 0 && (
        <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-slate-700 inline-flex items-center gap-1.5 mr-2">
            <Package className="w-4 h-4 text-emerald-600" />
            <span>Load from My Active Produce:</span>
          </span>
          {contextData.products.slice(0, 4).map((p) => (
            <button
              key={p._id}
              type="button"
              onClick={() => handleApplyContextProduct(p)}
              className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 font-semibold transition-colors"
            >
              {p.cropName} ({p.quantity} {p.unit})
            </button>
          ))}
        </div>
      )}

      {/* Optimization Parameter Form */}
      <form
        onSubmit={runFullIntelligence}
        className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-4"
      >
        <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <SlidersHorizontal className="w-4 h-4 text-emerald-600" />
          <span>Optimization Parameters</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Crop</label>
            <select
              value={crop}
              onChange={(e) => setCrop(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-slate-50"
            >
              <option value="Tomato">Tomato</option>
              <option value="Onion">Onion</option>
              <option value="Potato">Potato</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Quantity</label>
              <input
                type="number"
                min="0.1"
                step="0.5"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                required
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Unit</label>
              <select
                value={quantityUnit}
                onChange={(e) => setQuantityUnit(e.target.value)}
                className="w-full px-2.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-slate-50"
              >
                <option value="quintal">Quintal</option>
                <option value="kg">Kg</option>
                <option value="ton">Ton</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
              Farmer Pickup District
            </label>
            <select
              value={pickupDistrict}
              onChange={(e) => setPickupDistrict(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-slate-50"
            >
              {KARNATAKA_ORIGIN_DISTRICTS.map((d) => (
                <option key={d} value={d}>
                  {d}, Karnataka
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
              Forecast Horizon
            </label>
            <select
              value={horizonDays}
              onChange={(e) => setHorizonDays(Number(e.target.value))}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-slate-50"
            >
              <option value={7}>Next Market Week (~7–9d)</option>
              <option value={14}>2 Market Weeks (~14d)</option>
              <option value={21}>3 Market Weeks (~21d)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Vehicle Requirement</label>
            <select
              value={requiredVehicleType}
              onChange={(e) => setRequiredVehicleType(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-slate-50"
            >
              <option value="Any">Any Suitable Vehicle</option>
              <option value="Tractor">Tractor</option>
              <option value="Mini Truck">Mini Truck</option>
              <option value="Pickup Truck">Pickup Truck</option>
              <option value="Truck">Heavy Truck</option>
              <option value="Refrigerated Truck">Refrigerated Truck</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Loading (₹)</label>
              <input
                type="number"
                min="0"
                step="10"
                value={loadingExpense}
                onChange={(e) => setLoadingExpense(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Other (₹)</label>
              <input
                type="number"
                min="0"
                step="10"
                value={otherExpense}
                onChange={(e) => setOtherExpense(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
              Link Confirmed Order (Optional)
            </label>
            <select
              value={selectedOrderId}
              onChange={(e) => setSelectedOrderId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-slate-50"
            >
              <option value="">None (Use Fleet / Route Est.)</option>
              {(contextData.orders || []).map((o) => (
                <option key={o._id} value={o._id}>
                  {o.orderNumber} ({o.productId?.cropName})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-2">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={saveOptimizeToHistory}
                onChange={(e) => setSaveOptimizeToHistory(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600"
              />
              <span>Save optimization snapshot</span>
            </label>
            <button
              type="submit"
              disabled={loadingOptimize}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingOptimize ? 'animate-spin' : ''}`} />
              <span>{loadingOptimize ? 'Optimizing...' : 'Run Smart Optimization'}</span>
            </button>
          </div>
        </div>
      </form>

      {pageError && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{pageError}</span>
        </div>
      )}

      {/* A. Profit Overview KPI Cards */}
      <ProfitOverviewCard overview={activeOverview} />

      {/* D & Feature 6. Recommendation + OpenStreetMap Route Map */}
      <LogisticsRecommendation optimization={optimization} loading={loadingOptimize} />

      {/* B. Intelligent Market Comparison */}
      <MarketProfitComparison
        marketComparison={marketComparison}
        loading={loadingOptimize}
        selectedMarketName={calcForm.selectedMarket}
        onSelectMarket={handleSelectMarketRow}
      />

      {/* C. Smart Transporter Comparison */}
      <TransporterComparison
        transporterComparison={transporterComparison}
        loading={loadingTransporters}
        onSelectTransporter={handleSelectTransporter}
      />

      {/* E. Interactive Farmer Profit Calculator */}
      <ProfitCalculator
        form={calcForm}
        onChange={setCalcForm}
        onSubmit={handleCalculateSubmit}
        result={calcResult}
        calculating={calculating}
        error={calcError}
      />

      {/* Persisted Analysis Snapshots */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <History className="w-4 h-4 text-emerald-600" />
            <span>Saved Profit Intelligence Snapshots ({historyLogs.length})</span>
          </h3>
        </div>

        {historyLogs.length === 0 ? (
          <p className="text-xs text-slate-400">
            No saved profit snapshots yet. Enable "Save snapshot" when calculating or optimizing to archive your assumptions.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {historyLogs.map((log) => (
              <div
                key={log._id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                      {log.analysisType}
                    </span>
                    <strong className="text-slate-900">
                      {log.crop} ({log.assumptions?.normalizedQuantityQuintals} qtl)
                    </strong>
                    {log.results?.recommendedMarket && (
                      <span className="text-emerald-700 font-semibold">
                        → {log.results.recommendedMarket}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {formatDate(log.createdAt)} • Net Profit:{' '}
                    <strong className="text-slate-800">
                      {log.results?.estimatedNetProfit != null
                        ? formatCurrency(log.results.estimatedNetProfit)
                        : 'Pending Freight'}
                    </strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteHistory(log._id)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-rose-50 hover:text-rose-700 text-slate-500 inline-flex items-center gap-1 self-start sm:self-auto text-[11px] font-semibold"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
