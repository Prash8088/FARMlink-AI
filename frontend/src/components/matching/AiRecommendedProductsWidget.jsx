import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { matchingService } from '../../services/matchingService';
import { formatCurrency } from '../../utils/formatters';
import { Sparkles, MapPin, ArrowRight, RefreshCw, CheckCircle2 } from 'lucide-react';

export const AiRecommendedProductsWidget = ({ refreshTrigger = 0 }) => {
  const [matches, setMatches] = useState([]);
  const [meta, setMeta] = useState({ scoringMode: '', modelVersion: '' });
  const [loading, setLoading] = useState(true);

  const fetchRecommendations = useCallback(async () => {
    try {
      setLoading(true);
      const res = await matchingService.getMatchedProductsForBuyer(4);
      if (res.success && res.data) {
        setMatches(res.data.matches || []);
        setMeta({
          scoringMode: res.data.scoringMode || 'hybrid_ml',
          modelVersion: res.data.modelVersion || 'v5.0-gbrt'
        });
      }
    } catch (err) {
      console.warn('Could not load AI product recommendations:', err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRecommendations();
  }, [fetchRecommendations, refreshTrigger]);

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold uppercase tracking-wider mb-1">
            <Sparkles className="w-3 h-3" />
            <span>V5.0 AI Produce Matcher ({meta.scoringMode === 'hybrid_ml' ? meta.modelVersion : 'Fallback'})</span>
          </div>
          <h3 className="text-sm font-bold text-slate-900">
            Top AI-Recommended Produce Lots for Your Business
          </h3>
        </div>

        <button
          onClick={fetchRecommendations}
          disabled={loading}
          className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {loading ? (
        <div className="py-6 text-center text-xs text-slate-400">
          Scoring active harvests against your sourcing criteria...
        </div>
      ) : matches.length === 0 ? (
        <div className="p-6 text-center bg-slate-50 rounded-2xl text-xs text-slate-500">
          No active produce listings available to recommend right now.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {matches.map((item) => (
            <div
              key={item.productId}
              className="p-4 rounded-2xl border border-slate-200/90 hover:border-emerald-400 transition-all flex flex-col justify-between gap-3 bg-slate-50/40"
            >
              <div className="flex items-start gap-3">
                <img
                  src={
                    item.coverImage ||
                    'https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?auto=format&fit=crop&q=80&w=400'
                  }
                  alt={item.cropName}
                  className="w-14 h-14 rounded-xl object-cover shrink-0 border border-slate-200"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                      {item.matchScore}% Match
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500">
                      {item.estimatedDistanceKm} km
                    </span>
                  </div>
                  <h4 className="text-sm font-extrabold text-slate-900 truncate mt-1">
                    {item.cropName}
                  </h4>
                  <p className="text-[11px] text-slate-500 flex items-center gap-1 truncate">
                    <MapPin className="w-3 h-3 text-emerald-600 shrink-0" />
                    <span>
                      {item.farmerName} • {item.district}, {item.state}
                    </span>
                  </p>
                </div>
              </div>

              {item.matchReasons?.[0] && (
                <p className="text-[11px] text-slate-600 flex items-center gap-1.5 bg-white px-2.5 py-1.5 rounded-xl border border-slate-200/70">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span className="truncate">{item.matchReasons[0]}</span>
                </p>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 text-xs">
                <div>
                  <span className="font-extrabold text-emerald-700">
                    {formatCurrency(item.originalPricePerUnit || item.pricePerUnitQuintal)}
                  </span>
                  <span className="text-slate-400">
                    {' '}
                    / {item.originalUnit || 'quintal'} • {item.originalQuantity || item.quantityQuintals}{' '}
                    {item.originalUnit || 'quintal'}
                  </span>
                </div>
                <Link
                  to={`/marketplace/${item.productId}`}
                  className="font-bold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1"
                >
                  <span>Inspect</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default AiRecommendedProductsWidget;
