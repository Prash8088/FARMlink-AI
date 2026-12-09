import React, { useState, useEffect } from 'react';
import { matchingService } from '../../services/matchingService';
import { PRODUCT_CATEGORIES, QUALITY_GRADES, INDIAN_STATES } from '../../utils/constants';
import { Sliders, CheckCircle2, AlertCircle, Save, Sparkles } from 'lucide-react';

export const BuyerSourcingPreferencesCard = ({ onPreferencesSaved }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState(null);

  const [preferredCategories, setPreferredCategories] = useState([]);
  const [preferredCropsText, setPreferredCropsText] = useState('');
  const [preferredGrades, setPreferredGrades] = useState(['Grade A (Premium)', 'Grade B (Standard)']);
  const [preferredUnit, setPreferredUnit] = useState('quintal');
  const [minQuantity, setMinQuantity] = useState('');
  const [maxQuantity, setMaxQuantity] = useState('');
  const [maxPricePerUnit, setMaxPricePerUnit] = useState('');
  const [preferredStatesText, setPreferredStatesText] = useState('');
  const [maxDistanceKm, setMaxDistanceKm] = useState('600');
  const [isActivelySourcing, setIsActivelySourcing] = useState(true);

  useEffect(() => {
    const loadPrefs = async () => {
      try {
        setLoading(true);
        const res = await matchingService.getMyPreferences();
        if (res.success && res.data) {
          const p = res.data;
          setPreferredCategories(p.preferredCategories || []);
          setPreferredCropsText((p.preferredCrops || []).join(', '));
          setPreferredGrades(p.preferredGrades || ['Grade A (Premium)', 'Grade B (Standard)']);
          setPreferredUnit(p.preferredUnit || 'quintal');
          setMinQuantity(p.minQuantity != null ? String(p.minQuantity) : '');
          setMaxQuantity(p.maxQuantity != null ? String(p.maxQuantity) : '');
          setMaxPricePerUnit(p.maxPricePerUnit != null ? String(p.maxPricePerUnit) : '');
          setPreferredStatesText((p.preferredStates || []).join(', '));
          setMaxDistanceKm(p.maxDistanceKm != null ? String(p.maxDistanceKm) : '600');
          setIsActivelySourcing(p.isActivelySourcing !== false);
        }
      } catch (err) {
        console.warn('Could not load buyer sourcing preferences:', err.message);
      } finally {
        setLoading(false);
      }
    };
    loadPrefs();
  }, []);

  const toggleCategory = (cat) => {
    setPreferredCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const toggleGrade = (grade) => {
    setPreferredGrades((prev) =>
      prev.includes(grade) ? prev.filter((g) => g !== grade) : [...prev, grade]
    );
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      setMessage(null);
      const res = await matchingService.updateMyPreferences({
        preferredCategories,
        preferredCrops: preferredCropsText.split(',').map((s) => s.trim()).filter(Boolean),
        preferredGrades,
        preferredUnit,
        minQuantity: minQuantity !== '' ? Number(minQuantity) : null,
        maxQuantity: maxQuantity !== '' ? Number(maxQuantity) : null,
        maxPricePerUnit: maxPricePerUnit !== '' ? Number(maxPricePerUnit) : null,
        preferredStates: preferredStatesText.split(',').map((s) => s.trim()).filter(Boolean),
        maxDistanceKm: maxDistanceKm !== '' ? Number(maxDistanceKm) : 600,
        isActivelySourcing
      });

      if (res.success) {
        setMessage({ type: 'success', text: 'Sourcing profile updated & AI recommendations refreshed.' });
        setEditing(false);
        if (onPreferencesSaved) onPreferencesSaved(res.data);
      }
    } catch (err) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Failed to save sourcing preferences.'
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-xs text-xs text-slate-400">
        Loading sourcing criteria...
      </div>
    );
  }

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-xs space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-emerald-600" />
          <span>AI Sourcing Criteria</span>
        </h3>
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          className="text-xs font-bold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1"
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>{editing ? 'Close' : 'Configure'}</span>
        </button>
      </div>

      {message && (
        <div
          className={`p-3 rounded-xl text-xs flex items-center gap-2 border ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {!editing ? (
        <div className="space-y-3 text-xs">
          <div className="flex items-center justify-between p-2.5 bg-slate-50 rounded-xl border border-slate-100">
            <span className="text-slate-500 font-medium">Sourcing Status</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                isActivelySourcing
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {isActivelySourcing ? 'ACTIVELY SOURCING' : 'PAUSED'}
            </span>
          </div>

          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase block mb-1">
              Target Categories
            </span>
            <div className="flex flex-wrap gap-1.5">
              {preferredCategories.length > 0 ? (
                preferredCategories.map((c) => (
                  <span key={c} className="px-2 py-0.5 bg-blue-50 text-blue-800 rounded-md text-[11px] font-semibold">
                    {c}
                  </span>
                ))
              ) : (
                <span className="text-slate-400 italic">All agricultural categories</span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
              <span className="text-[10px] text-slate-400 uppercase font-bold block">Lot Range</span>
              <span className="font-bold text-slate-800">
                {minQuantity || 'Any'} – {maxQuantity || 'Any'} {preferredUnit}
              </span>
            </div>
            <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
              <span className="text-[10px] text-slate-400 uppercase font-bold block">Max Ceiling</span>
              <span className="font-bold text-slate-800">
                {maxPricePerUnit ? `₹${maxPricePerUnit}/${preferredUnit}` : 'Flexible'}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-3.5 text-xs">
          <label className="flex items-center justify-between p-2.5 bg-slate-50 rounded-xl border border-slate-200 cursor-pointer">
            <span className="font-bold text-slate-700">Actively Sourcing Produce</span>
            <input
              type="checkbox"
              checked={isActivelySourcing}
              onChange={(e) => setIsActivelySourcing(e.target.checked)}
              className="rounded text-emerald-600 focus:ring-emerald-500"
            />
          </label>

          <div>
            <span className="font-bold text-slate-700 block mb-1.5">Preferred Categories</span>
            <div className="flex flex-wrap gap-1.5">
              {PRODUCT_CATEGORIES.map((cat) => (
                <button
                  type="button"
                  key={cat}
                  onClick={() => toggleCategory(cat)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                    preferredCategories.includes(cat)
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">
              Target Crops (comma-separated)
            </label>
            <input
              type="text"
              value={preferredCropsText}
              onChange={(e) => setPreferredCropsText(e.target.value)}
              placeholder="e.g. Organic Wheat, Red Onion, Toor Dal"
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800"
            />
          </div>

          <div>
            <span className="font-bold text-slate-700 block mb-1.5">Acceptable Quality Grades</span>
            <div className="flex flex-wrap gap-1.5">
              {QUALITY_GRADES.map((g) => (
                <button
                  type="button"
                  key={g}
                  onClick={() => toggleGrade(g)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                    preferredGrades.includes(g)
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {g.split(' ')[0]} {g.split(' ')[1]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Unit</label>
              <select
                value={preferredUnit}
                onChange={(e) => setPreferredUnit(e.target.value)}
                className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl"
              >
                <option value="quintal">Quintal</option>
                <option value="kg">Kg</option>
                <option value="ton">Ton</option>
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Min Qty</label>
              <input
                type="number"
                min="0"
                step="any"
                value={minQuantity}
                onChange={(e) => setMinQuantity(e.target.value)}
                className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Max Qty</label>
              <input
                type="number"
                min="0"
                step="any"
                value={maxQuantity}
                onChange={(e) => setMaxQuantity(e.target.value)}
                className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-bold text-slate-700 block mb-1">
                Max Price (₹/{preferredUnit})
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={maxPricePerUnit}
                onChange={(e) => setMaxPricePerUnit(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Max Distance (km)</label>
              <input
                type="number"
                min="10"
                value={maxDistanceKm}
                onChange={(e) => setMaxDistanceKm(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl"
              />
            </div>
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">
              Preferred Sourcing States (comma-separated)
            </label>
            <input
              type="text"
              value={preferredStatesText}
              onChange={(e) => setPreferredStatesText(e.target.value)}
              placeholder={`e.g. ${INDIAN_STATES.slice(7, 10).join(', ')}`}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl flex items-center justify-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving Preferences...' : 'Save Sourcing Profile'}</span>
          </button>
        </form>
      )}
    </div>
  );
};

export default BuyerSourcingPreferencesCard;
