import React, { useState, useEffect, useCallback } from 'react';
import { matchingService } from '../../services/matchingService';
import {
  Sparkles,
  Building2,
  MapPin,
  ShieldCheck,
  RefreshCw,
  ThumbsUp,
  ThumbsDown,
  Cpu,
  CheckCircle2,
  AlertCircle,
  TrendingUp
} from 'lucide-react';

const TIER_STYLES = {
  TOP_MATCH: {
    label: 'Top AI Match',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    ring: 'border-emerald-300 bg-emerald-50/40'
  },
  STRONG_FIT: {
    label: 'Strong Fit',
    badge: 'bg-blue-100 text-blue-800 border-blue-200',
    ring: 'border-blue-200 bg-white'
  },
  MODERATE_FIT: {
    label: 'Moderate Fit',
    badge: 'bg-amber-100 text-amber-800 border-amber-200',
    ring: 'border-slate-200 bg-white'
  },
  LOW_FIT: {
    label: 'Low Compatibility',
    badge: 'bg-slate-100 text-slate-600 border-slate-200',
    ring: 'border-slate-200 bg-slate-50/50'
  }
};

export const AiBuyerMatchesPanel = ({ product }) => {
  const [matches, setMatches] = useState([]);
  const [meta, setMeta] = useState({ modelVersion: '', scoringMode: '', totalCandidates: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedbackBusy, setFeedbackBusy] = useState(null);

  const fetchMatches = useCallback(async () => {
    if (!product?._id) return;
    try {
      setLoading(true);
      setError('');
      const res = await matchingService.getMatchedBuyersForProduct(product._id, 10);
      if (res.success && res.data) {
        setMatches(res.data.matches || []);
        setMeta({
          modelVersion: res.data.modelVersion || 'v5.0-gbrt',
          scoringMode: res.data.scoringMode || 'hybrid_ml',
          totalCandidates: res.data.totalCandidates || 0
        });
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to compute AI buyer recommendations.');
    } finally {
      setLoading(false);
    }
  }, [product?._id]);

  useEffect(() => {
    fetchMatches();
  }, [fetchMatches]);

  const handleFeedback = async (match, action) => {
    try {
      setFeedbackBusy(match.buyerId);
      const res = await matchingService.recordFeedback({
        productId: product._id,
        buyerId: match.buyerId,
        action,
        matchScore: match.matchScore,
        predictedConversionProb: match.predictedConversionProb,
        scoringMode: meta.scoringMode
      });
      if (res.success) {
        setMatches((prev) =>
          prev.map((m) => (m.buyerId === match.buyerId ? { ...m, feedbackAction: action } : m))
        );
      }
    } catch (err) {
      console.warn('Could not save feedback:', err.message);
    } finally {
      setFeedbackBusy(null);
    }
  };

  if (!product) return null;

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 overflow-hidden shadow-xs">
      {/* Header */}
      <div className="p-6 bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 text-white flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[11px] font-bold uppercase tracking-wider mb-2">
            <Sparkles className="w-3.5 h-3.5" />
            <span>FARMlink AI V5.0 • Intelligent Buyer Matching</span>
          </div>
          <h3 className="text-lg sm:text-xl font-extrabold tracking-tight">
            AI Recommended Buyers for {product.cropName}
          </h3>
          <p className="text-xs text-slate-300 mt-0.5">
            Ranked across {meta.totalCandidates} registered buyers by crop compatibility, price fit, lot quantity, quality grade & haulage proximity.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 text-[11px] font-semibold flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-emerald-300" />
            <span>
              {meta.scoringMode === 'hybrid_ml' ? `ML Model (${meta.modelVersion})` : 'Heuristic Fallback'}
            </span>
          </div>
          <button
            onClick={fetchMatches}
            disabled={loading}
            className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-xl transition-colors flex items-center gap-1.5 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Re-Rank</span>
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-6">
        {loading ? (
          <div className="py-10 text-center space-y-2">
            <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs text-slate-500 font-medium">
              Running ML compatibility scoring across buyer profiles...
            </p>
          </div>
        ) : error ? (
          <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : matches.length === 0 ? (
          <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-xs text-slate-500">
            No active buyers found to match against this listing yet.
          </div>
        ) : (
          <div className="space-y-4">
            {matches.map((match, idx) => {
              const tierCfg = TIER_STYLES[match.tier] || TIER_STYLES.MODERATE_FIT;
              const breakdown = match.compatibilityBreakdown || {};

              return (
                <div
                  key={match.buyerId}
                  className={`p-5 rounded-2xl border transition-all space-y-4 ${tierCfg.ring}`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div className="w-11 h-11 rounded-2xl bg-slate-900 text-white font-black flex items-center justify-center text-sm shrink-0">
                        #{idx + 1}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-sm font-extrabold text-slate-900 truncate">
                            {match.businessName}
                          </h4>
                          {match.isVerified && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                              <ShieldCheck className="w-3 h-3" />
                              Verified
                            </span>
                          )}
                          <span
                            className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${tierCfg.badge}`}
                          >
                            {tierCfg.label}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Building2 className="w-3.5 h-3.5 text-slate-400" />
                            {match.businessType}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-slate-400" />
                            {match.district}, {match.state} ({match.estimatedDistanceKm} km est.)
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Score Gauge & Actions */}
                    <div className="flex items-center gap-4 shrink-0 justify-between sm:justify-end">
                      <div className="text-right">
                        <span className="text-[10px] font-bold text-slate-400 uppercase block">
                          Match Score
                        </span>
                        <span className="text-2xl font-black text-emerald-700">
                          {match.matchScore}%
                        </span>
                        <span className="text-[10px] text-slate-400 block">
                          Conf: {Math.round((match.confidence || 0.7) * 100)}%
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => handleFeedback(match, 'SHORTLISTED')}
                          disabled={feedbackBusy === match.buyerId}
                          title="Shortlist Buyer"
                          className={`p-2 rounded-xl border text-xs font-bold transition-colors ${
                            match.feedbackAction === 'SHORTLISTED'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white hover:bg-emerald-50 text-slate-600 border-slate-200'
                          }`}
                        >
                          <ThumbsUp className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleFeedback(match, 'DISMISSED')}
                          disabled={feedbackBusy === match.buyerId}
                          title="Dismiss Match"
                          className={`p-2 rounded-xl border text-xs font-bold transition-colors ${
                            match.feedbackAction === 'DISMISSED'
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-white hover:bg-rose-50 text-slate-500 border-slate-200'
                          }`}
                        >
                          <ThumbsDown className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Compatibility Dimension Bars */}
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 pt-2 border-t border-slate-200/60">
                    {[
                      { label: 'Crop Fit', val: breakdown.cropScore },
                      { label: 'Price Fit', val: breakdown.priceScore },
                      { label: 'Qty Fit', val: breakdown.quantityScore },
                      { label: 'Quality', val: breakdown.qualityScore },
                      { label: 'Location', val: breakdown.locationScore },
                      { label: 'Reliability', val: breakdown.reliabilityScore }
                    ].map((dim) => (
                      <div key={dim.label} className="bg-slate-50/90 p-2 rounded-xl border border-slate-200/70">
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-600 mb-1">
                          <span>{dim.label}</span>
                          <span>{Math.round(dim.val || 0)}%</span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 rounded-full"
                            style={{ width: `${Math.min(100, Math.max(0, dim.val || 0))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Explainable Match Reasons */}
                  {match.matchReasons && match.matchReasons.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {match.matchReasons.map((reason, rIdx) => (
                        <span
                          key={rIdx}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-medium text-slate-700"
                        >
                          <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                          {reason}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default AiBuyerMatchesPanel;
