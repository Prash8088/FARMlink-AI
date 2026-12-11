import React from 'react';
import { formatCurrency } from '../../utils/formatters';
import { Calculator, Save, AlertTriangle, CheckCircle2 } from 'lucide-react';

export const ProfitCalculator = ({
  form,
  onChange,
  onSubmit,
  result = null,
  calculating = false,
  error = ''
}) => {
  const handleField = (field, value) => {
    onChange((prev) => ({ ...prev, [field]: value }));
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-emerald-100 text-emerald-700">
            <Calculator className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-slate-900">Interactive Farmer Profit Calculator</h3>
            <p className="text-[11px] text-slate-500">
              Unit-normalized revenue minus transport, loading, and other recorded expenses
            </p>
          </div>
        </div>
      </div>

      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Crop</label>
            <input
              type="text"
              value={form.crop}
              onChange={(e) => handleField('crop', e.target.value)}
              placeholder="Tomato / Onion / Potato"
              required
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Quantity</label>
            <input
              type="number"
              min="0.01"
              step="0.1"
              value={form.quantity}
              onChange={(e) => handleField('quantity', e.target.value)}
              required
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Quantity Unit</label>
            <select
              value={form.quantityUnit}
              onChange={(e) => handleField('quantityUnit', e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="quintal">Quintal (100 kg)</option>
              <option value="kg">Kilogram (kg)</option>
              <option value="ton">Metric Ton (10 qtl)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Selling Market</label>
            <input
              type="text"
              value={form.selectedMarket}
              onChange={(e) => handleField('selectedMarket', e.target.value)}
              placeholder="e.g. Kolar"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Selling Price (₹)</label>
            <input
              type="number"
              min="0.01"
              step="1"
              value={form.sellingPrice}
              onChange={(e) => handleField('sellingPrice', e.target.value)}
              required
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Price Unit</label>
            <select
              value={form.priceUnit}
              onChange={(e) => handleField('priceUnit', e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="quintal">INR / Quintal</option>
              <option value="kg">INR / Kg</option>
              <option value="ton">INR / Ton</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
              Transport Expense (₹)
            </label>
            <input
              type="number"
              min="0"
              step="10"
              value={form.transportCost}
              onChange={(e) => handleField('transportCost', e.target.value)}
              placeholder="Leave blank if unknown"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
              Loading / Unloading (₹)
            </label>
            <input
              type="number"
              min="0"
              step="10"
              value={form.loadingCost}
              onChange={(e) => handleField('loadingCost', e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
              Other Expenses (₹)
            </label>
            <input
              type="number"
              min="0"
              step="10"
              value={form.otherExpenses}
              onChange={(e) => handleField('otherExpenses', e.target.value)}
              placeholder="Commission / bags"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center justify-between gap-3 pt-4">
            <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-700">
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={form.priceUnitConfirmed}
                  onChange={(e) => handleField('priceUnitConfirmed', e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Confirm price unit matches market quote</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.saveToHistory}
                  onChange={(e) => handleField('saveToHistory', e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span className="inline-flex items-center gap-1">
                  <Save className="w-3 h-3 text-slate-500" /> Save snapshot to history
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={calculating}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
            >
              {calculating ? 'Calculating...' : 'Calculate Net Profit'}
            </button>
          </div>
        </div>
      </form>

      {error && (
        <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-extrabold text-slate-900 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Expense Breakdown ({result.normalizedQuantityQuintals} quintals @ {formatCurrency(result.sellingPricePerQuintal)}/qtl)</span>
            </span>
            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
              {result.priceSource}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-2.5 rounded-xl bg-white border border-slate-200">
              <span className="text-[10px] text-slate-400 uppercase font-bold block">Gross Revenue</span>
              <span className="font-extrabold text-slate-900">{formatCurrency(result.grossRevenue)}</span>
            </div>
            <div className="p-2.5 rounded-xl bg-white border border-slate-200">
              <span className="text-[10px] text-slate-400 uppercase font-bold block">Transport Cost</span>
              <span className="font-bold text-amber-800">
                {result.expenseBreakdown?.transportCostMissing
                  ? 'Missing'
                  : formatCurrency(result.expenseBreakdown?.transportationExpense)}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-white border border-slate-200">
              <span className="text-[10px] text-slate-400 uppercase font-bold block">Loading Cost</span>
              <span className="font-bold text-slate-700">{formatCurrency(result.expenseBreakdown?.loadingExpense)}</span>
            </div>
            <div className="p-2.5 rounded-xl bg-white border border-slate-200">
              <span className="text-[10px] text-slate-400 uppercase font-bold block">Other Costs</span>
              <span className="font-bold text-slate-700">{formatCurrency(result.expenseBreakdown?.otherExpenses)}</span>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
              <span className="text-[10px] text-emerald-700 uppercase font-bold block">Est. Net Profit</span>
              <span className="font-extrabold text-emerald-900">
                {result.estimatedNetProfit !== null ? formatCurrency(result.estimatedNetProfit) : 'Pending Freight'}
              </span>
            </div>
          </div>

          <ul className="list-disc pl-5 text-[11px] text-slate-500 space-y-0.5">
            {(result.warnings || []).map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
