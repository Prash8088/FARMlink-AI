import React from 'react';
import { formatCurrency } from '../../utils/formatters';
import { IndianRupee, TrendingUp, Receipt, Scale, AlertTriangle } from 'lucide-react';

export const ProfitOverviewCard = ({ overview }) => {
  if (!overview) {
    return (
      <div className="p-6 rounded-3xl bg-white border border-slate-200 text-xs text-slate-400 text-center">
        Run Profit Optimization or Calculation to view estimated net profit metrics.
      </div>
    );
  }

  const gross = overview.grossRevenue;
  const expenses = overview.totalExpenses;
  const net = overview.estimatedNetProfit;
  const perQtl = overview.profitPerQuintal;
  const missingTransport = overview.hasCompleteExpenses === false;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase text-slate-500">Estimated Gross Revenue</span>
            <IndianRupee className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">
            {gross !== null && gross !== undefined ? formatCurrency(gross) : 'N/A'}
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">
            {overview.normalizedQuantityQuintals} qtl @ {overview.sellingPricePerQuintal ? `${formatCurrency(overview.sellingPricePerQuintal)}/qtl` : '—'}
          </span>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase text-slate-500">Estimated Total Expenses</span>
            <Receipt className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">
            {expenses !== null && expenses !== undefined ? formatCurrency(expenses) : 'Incomplete'}
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">
            {missingTransport
              ? 'Transport cost missing (not treated as ₹0)'
              : 'Freight + loading + recorded costs'}
          </span>
        </div>

        <div className={`rounded-3xl border p-5 shadow-xs ${missingTransport ? 'bg-amber-50/70 border-amber-200' : net >= 0 ? 'bg-emerald-50/70 border-emerald-200' : 'bg-rose-50/70 border-rose-200'}`}>
          <div className="flex items-center justify-between">
            <span className={`text-[10px] font-bold uppercase ${missingTransport ? 'text-amber-800' : net >= 0 ? 'text-emerald-800' : 'text-rose-800'}`}>
              Estimated Net Profit
            </span>
            <TrendingUp className={`w-4 h-4 ${missingTransport ? 'text-amber-700' : net >= 0 ? 'text-emerald-700' : 'text-rose-700'}`} />
          </div>
          <div className={`text-2xl font-extrabold mt-2 ${missingTransport ? 'text-amber-900' : net >= 0 ? 'text-emerald-950' : 'text-rose-900'}`}>
            {net !== null && net !== undefined ? formatCurrency(net) : 'Pending Freight'}
          </div>
          <span className="text-[11px] text-slate-600 mt-1 block">
            {overview.subtitle || 'Estimated net after recorded expenses'}
          </span>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase text-slate-500">Profit per Quintal</span>
            <Scale className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">
            {perQtl !== null && perQtl !== undefined ? `${formatCurrency(perQtl)} / qtl` : 'Pending Freight'}
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">
            {overview.netMarginPct !== null && overview.netMarginPct !== undefined
              ? `${overview.netMarginPct}% estimated net margin`
              : 'Normalized per 100 kg'}
          </span>
        </div>
      </div>

      {missingTransport && (
        <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            Transportation cost was left blank and is <strong>NOT treated as ₹0</strong>. Pre-transport margin is{' '}
            <strong>{formatCurrency(overview.preTransportMargin)}</strong>. Enter freight cost or select a transporter quote to finalize net profit.
          </span>
        </div>
      )}
    </div>
  );
};
