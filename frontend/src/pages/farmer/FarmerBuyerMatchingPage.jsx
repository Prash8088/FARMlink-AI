import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { productService } from '../../services/productService';
import { AiBuyerMatchesPanel } from '../../components/matching/AiBuyerMatchesPanel';
import { formatCurrency } from '../../utils/formatters';
import { Sparkles, Package, Plus, ArrowRight } from 'lucide-react';

export const FarmerBuyerMatchingPage = () => {
  const [products, setProducts] = useState([]);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadProducts = async () => {
      try {
        setLoading(true);
        const res = await productService.getMyProducts({ status: 'available', limit: 50 });
        if (res.success && res.data?.products) {
          setProducts(res.data.products);
          if (res.data.products.length > 0) {
            setSelectedProduct(res.data.products[0]);
          }
        }
      } catch (err) {
        console.warn('Could not load farmer products for AI matching:', err.message);
      } finally {
        setLoading(false);
      }
    };
    loadProducts();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              AI Buyer Matching Console
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-emerald-100 text-emerald-800 tracking-wider">
              V5.0 ML Live
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Select any of your active crop listings to discover and rank best-fit commercial buyers using Scikit-learn compatibility scoring.
          </p>
        </div>

        <Link
          to="/dashboard/farmer/products/new"
          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Add Produce Listing</span>
        </Link>
      </div>

      {loading ? (
        <div className="p-10 text-center bg-white rounded-3xl border border-slate-200 text-xs text-slate-400">
          Loading your active crop listings...
        </div>
      ) : products.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-3xl border border-slate-200 space-y-3">
          <Package className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="text-base font-bold text-slate-900">No Active Crop Listings Found</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Publish an available crop listing first so the AI Buyer Matching engine can evaluate buyer preferences, budgets, and distance corridors.
          </p>
          <Link
            to="/dashboard/farmer/products/new"
            className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-emerald-600 text-white text-xs font-bold rounded-xl"
          >
            <Plus className="w-4 h-4" />
            <span>Create Crop Listing</span>
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Crop Selector Strip */}
          <div className="bg-white rounded-3xl border border-slate-200/90 p-4 shadow-xs">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-3">
              Select Active Crop Listing ({products.length})
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {products.map((prod) => {
                const isSelected = selectedProduct?._id === prod._id;
                return (
                  <button
                    key={prod._id}
                    type="button"
                    onClick={() => setSelectedProduct(prod)}
                    className={`p-3.5 rounded-2xl border text-left transition-all flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/20'
                        : 'border-slate-200 hover:border-emerald-300 bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <h4 className="text-xs font-extrabold text-slate-900 truncate">
                        {prod.cropName}
                      </h4>
                      <p className="text-[11px] text-slate-500 truncate">
                        {prod.quantity} {prod.unit} @ {formatCurrency(prod.pricePerUnit)}/{prod.unit}
                      </p>
                      <p className="text-[10px] text-slate-400 truncate">{prod.category}</p>
                    </div>
                    <ArrowRight
                      className={`w-4 h-4 shrink-0 ${
                        isSelected ? 'text-emerald-600' : 'text-slate-300'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Ranked Buyer Matches */}
          {selectedProduct && <AiBuyerMatchesPanel product={selectedProduct} />}
        </div>
      )}
    </div>
  );
};

export default FarmerBuyerMatchingPage;
