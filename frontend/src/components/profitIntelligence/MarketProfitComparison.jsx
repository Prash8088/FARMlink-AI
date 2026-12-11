import React from 'react';
import { formatCurrency } from '../../utils/formatters';
import { Award, MapPin, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

const RELIABILITY_BADGES = {
  High: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Moderate: 'bg-amber-100 text-amber-800 border-amber-200',
  Low: 'bg-rose-100 text-rose-800 border-rose-200'
};

export const MarketProfitComparison = ({
  marketComparison,
  loading = false,
  selectedMarketName = '',
  onSelectMarket
}) => {
  if (loading) {
    return <div className="h-56 bg-slate-100 rounded-3xl animate-pulse" />;
  }

  if (!marketComparison) {
    return (
      <div className="p-8 rounded-3xl bg-white border border-slate-200 text-center text-xs text-slate-400">
        No market profit comparison loaded yet.
      </div>
    );
  }

  const markets = marketComparison.comparableMarkets || [];
  const excluded = marketComparison.excludedMarkets || [];

  return (
    <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-extrabold text-slate-900">
            Intelligent Market Net-Profit Comparison — {marketComparison.crop}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Ranked strictly by Estimated Net Profit for {marketComparison.normalizedQuantityQuintals} quintals (not by raw selling price alone).
          </p>
        </div>
        <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold self-start sm:self-auto">
          {markets.length} Eligible • {excluded.length} Excluded
        </span>
      </div>

      {marketComparison.recommendationExplanation && (
        <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-950 flex items-start gap-2.5">
          <Award className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <span>{marketComparison.recommendationExplanation}</span>
        </div>
      )}

      {!marketComparison.aiForecastAvailable && (
        <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>{marketComparison.aiStatusNote}</span>
        </div>
      )}

      {markets.length === 0 ? (
        <div className="p-8 rounded-2xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">
          {marketComparison.message || 'Insufficient market prediction or verified transport cost data to compare markets.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[10px] uppercase text-slate-500">
                <th className="py-2.5 pr-3">Rank</th>
                <th className="py-2.5 pr-4">Mandi Market</th>
                <th className="py-2.5 pr-4">Hist. Price</th>
                <th className="py-2.5 pr-4">ML Forecast (80% Band)</th>
                <th className="py-2.5 pr-4">Distance</th>
                <th className="py-2.5 pr-4">Freight Cost</th>
                <th className="py-2.5 pr-4">Est. Net Profit</th>
                <th className="py-2.5 pr-4">Net / Qtl</th>
                <th className="py-2.5 pr-3">Reliability</th>
                {onSelectMarket && <th className="py-2.5">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {markets.map((m) => {
                const isSelected = selectedMarketName === m.market;
                return (
                  <tr
                    key={`${m.market}-${m.district}`}
                    className={`transition-colors ${isSelected ? 'bg-emerald-50/70' : 'hover:bg-slate-50'}`}
                  >
                    <td className="py-3 pr-3 font-extrabold text-slate-700">#{m.rank}</td>
                    <td className="py-3 pr-4">
                      <div className="font-bold text-slate-900 flex items-center gap-1">
                        <span>{m.market}</span>
                        {m.rank === 1 && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-bold">
                            BEST NET
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                        <MapPin className="w-3 h-3" />
                        <span>{m.district} • Obs {m.lastObservationDate}</span>
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-slate-700 font-semibold">
                      {m.lastObservedPrice != null ? `${formatCurrency(m.lastObservedPrice)}/qtl` : '—'}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="font-bold text-slate-900">{formatCurrency(m.predictedPrice)}/qtl</div>
                      {m.lowerEstimate != null && (
                        <div className="text-[10px] text-slate-500">
                          {formatCurrency(m.lowerEstimate)} – {formatCurrency(m.upperEstimate)}
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-slate-700">
                      {m.distanceKm != null ? `${m.distanceKm} km` : 'Unavailable'}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-amber-800">{formatCurrency(m.transportCost)}</div>
                      <div className="text-[10px] text-slate-500">
                        {m.transportCostType === 'ACTUAL_TRANSPORTER_QUOTATION'
                          ? 'Binding V4 Quote'
                          : m.transportCostType === 'USER_SUPPLIED'
                            ? 'User Input'
                            : 'V4 Benchmark Est.'}
                      </div>
                    </td>
                    <td className="py-3 pr-4 font-extrabold text-emerald-800">
                      {formatCurrency(m.estimatedNetProfit)}
                    </td>
                    <td className="py-3 pr-4 font-bold text-slate-800">
                      {formatCurrency(m.profitPerQuintal)}
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          RELIABILITY_BADGES[m.reliabilityCategory] || RELIABILITY_BADGES.Moderate
                        }`}
                      >
                        {m.reliabilityCategory}
                      </span>
                    </td>
                    {onSelectMarket && (
                      <td className="py-3">
                        <button
                          type="button"
                          onClick={() => onSelectMarket(m)}
                          className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                        >
                          {isSelected ? (
                            <>
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Loaded</span>
                            </>
                          ) : (
                            <span>Use Market</span>
                          )}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {excluded.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1">
          <div className="font-bold text-slate-800 flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-slate-500" />
            <span>Excluded from Definitive Ranking ({excluded.length})</span>
          </div>
          <p>
            {excluded.slice(0, 4).map((e) => `${e.market}: ${e.exclusionReason}`).join(' | ')}
          </p>
        </div>
      )}
    </div>
  );
};
