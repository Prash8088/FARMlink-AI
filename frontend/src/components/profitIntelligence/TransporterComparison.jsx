import React from 'react';
import { Link } from 'react-router-dom';
import { formatCurrency } from '../../utils/formatters';
import { Truck, CheckCircle2, XCircle, ShieldCheck, ArrowRight, AlertTriangle } from 'lucide-react';

export const TransporterComparison = ({
  transporterComparison,
  loading = false,
  selectedTransporterId = '',
  onSelectTransporter
}) => {
  if (loading) {
    return <div className="h-48 bg-slate-100 rounded-3xl animate-pulse" />;
  }

  if (!transporterComparison) {
    return null;
  }

  const eligible = transporterComparison.eligibleOptions || [];
  const ineligible = transporterComparison.ineligibleOptions || [];

  return (
    <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Truck className="w-4 h-4 text-emerald-600" />
            <span>Smart Transporter Selection (Capacity, Route & Cost Screened)</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Shipment weight: <strong>{transporterComparison.requiredQuantityQuintals} quintals</strong> • Screening criteria: capacity ≥ shipment, availability, corridor suitability, lowest valid freight cost.
          </p>
        </div>
        <Link
          to="/dashboard/farmer/logistics"
          className="text-xs font-bold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1 self-start sm:self-auto"
        >
          <span>Manage V4 Logistics</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {transporterComparison.selectionExplanation && (
        <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200 text-xs text-indigo-950 flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
          <span>{transporterComparison.selectionExplanation}</span>
        </div>
      )}

      {eligible.length === 0 ? (
        <div className="p-6 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            No registered transporters met all capacity, availability, and route criteria for this shipment. Check excluded carriers below or request open bids in V4 Logistics.
          </span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {eligible.map((opt) => {
            const isChosen =
              selectedTransporterId &&
              (selectedTransporterId === opt.transporterId || selectedTransporterId === opt.quotationId);
            return (
              <div
                key={`${opt.transporterId}-${opt.quotationId || opt.vehicleNumber}`}
                className={`p-4 rounded-2xl border transition-all ${
                  opt.rank === 1
                    ? 'border-emerald-300 bg-emerald-50/50'
                    : isChosen
                      ? 'border-indigo-300 bg-indigo-50/30'
                      : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-extrabold text-slate-900">
                        #{opt.rank} {opt.transporterName}
                      </span>
                      {opt.rank === 1 && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                          Recommended
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      {opt.vehicleType} ({opt.vehicleNumber}) • Capacity: <strong>{opt.capacityInQuintals} qtl</strong>
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-base font-extrabold text-emerald-800">
                      {formatCurrency(opt.totalCost)}
                    </div>
                    <span className="text-[10px] font-semibold text-slate-500">
                      {opt.costIsBindingQuote ? `Quote (${opt.quoteStatus})` : 'V4 Benchmark Est.'}
                    </span>
                  </div>
                </div>

                <div className="mt-3 pt-3 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                  <span>
                    Route: <strong>{opt.estimatedDistanceKm != null ? `${opt.estimatedDistanceKm} km` : 'N/A'}</strong> •{' '}
                    {opt.estimatedDeliveryTime || 'ETA N/A'}
                  </span>
                  {onSelectTransporter && (
                    <button
                      type="button"
                      onClick={() => onSelectTransporter(opt)}
                      className="px-3 py-1 rounded-xl bg-slate-900 hover:bg-emerald-700 text-white font-bold text-[11px] inline-flex items-center gap-1 transition-colors"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Use Freight Cost</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {ineligible.length > 0 && (
        <div className="space-y-2 pt-2">
          <h4 className="text-xs font-bold text-slate-600 uppercase tracking-wider">
            Screened Out / Ineligible Carriers ({ineligible.length})
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {ineligible.map((opt, idx) => (
              <div
                key={`${opt.transporterId}-${idx}`}
                className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-start gap-2"
              >
                <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-slate-800">
                    {opt.transporterName} ({opt.vehicleType}, {opt.capacityInQuintals} qtl)
                  </strong>
                  <div className="text-rose-700 mt-0.5">
                    {(opt.ineligibleReasons || []).join(' • ')}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
