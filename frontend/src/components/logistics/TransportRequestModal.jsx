import React, { useState, useEffect } from 'react';
import { logisticsService } from '../../services/logisticsService';
import { formatCurrency } from '../../utils/formatters';
import {
  Truck,
  Calendar,
  MapPin,
  Package,
  Layers,
  AlertCircle,
  X,
  CheckCircle,
  Clock,
  Navigation,
  ShieldAlert
} from 'lucide-react';

export const TransportRequestModal = ({ order, isOpen, onClose, onRequestCreated }) => {
  const [preferredPickupDate, setPreferredPickupDate] = useState('');
  const [requiredVehicleType, setRequiredVehicleType] = useState('Any');
  const [specialHandling, setSpecialHandling] = useState('Standard Bulk Dry');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [routeEstimate, setRouteEstimate] = useState(null);

  // Set default pickup date to 2 days from today
  useEffect(() => {
    if (isOpen) {
      const defaultDate = new Date();
      defaultDate.setDate(defaultDate.getDate() + 2);
      setPreferredPickupDate(defaultDate.toISOString().split('T')[0]);
      fetchRouteEstimate();
    }
  }, [isOpen]);

  const fetchRouteEstimate = async () => {
    if (!order) return;
    try {
      const product = order.productId;
      const res = await logisticsService.estimateRoute({
        originDistrict: product?.district || order.deliveryLocation?.district,
        originState: product?.state || order.deliveryLocation?.state,
        destDistrict: order.deliveryLocation?.district,
        destState: order.deliveryLocation?.state
      });
      if (res.success && res.data) {
        setRouteEstimate(res.data);
      }
    } catch (e) {
      // Non-critical, fallback will be used
    }
  };

  if (!isOpen || !order) return null;

  const cropQuantity = order.agreedQuantity || order.requestedQuantity;
  const cropUnit = order.unit || 'quintal';
  const product = order.productId;

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      setLoading(true);
      setError('');

      const res = await logisticsService.createTransportRequest({
        orderId: order._id,
        preferredPickupDate,
        requiredVehicleType,
        specialHandling,
        deliveryInstructions
      });

      if (res.success) {
        if (onRequestCreated) onRequestCreated(res.data);
        onClose();
      }
    } catch (err) {
      setError(
        err.response?.data?.message || 'Failed to create transport request. Please check your inputs.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-xl w-full border border-slate-200 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="bg-gradient-to-r from-amber-700 to-yellow-800 p-5 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center">
              <Truck className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-extrabold text-lg">Request Farm Freight Transport</h3>
              <p className="text-xs text-amber-100">
                Order #{order.orderNumber} • {cropQuantity} {cropUnit} {product?.cropName}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-white/20 text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-2xl flex items-center gap-2.5 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Route Preview Cards */}
          <div className="grid grid-cols-2 gap-3 p-3.5 bg-slate-50 border border-slate-200/90 rounded-2xl text-xs">
            <div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Pickup Origin
              </span>
              <p className="font-semibold text-slate-800 truncate mt-0.5">
                {product?.district}, {product?.state}
              </p>
              <p className="text-[11px] text-slate-500 truncate">{product?.village || 'Farm Gate'}</p>
            </div>
            <div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Destination Delivery
              </span>
              <p className="font-semibold text-slate-800 truncate mt-0.5">
                {order.deliveryLocation?.district}, {order.deliveryLocation?.state}
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {order.deliveryLocation?.address || 'Procurement Depot'}
              </p>
            </div>
          </div>

          {routeEstimate && (
            <div className="flex items-center justify-between px-4 py-2.5 bg-amber-50/70 border border-amber-200/80 rounded-2xl text-xs text-amber-900 font-medium">
              <div className="flex items-center gap-2">
                <Navigation className="w-3.5 h-3.5 text-amber-700" />
                <span>Road Distance: <strong>{routeEstimate.distanceKm} km</strong></span>
              </div>
              <div className="flex items-center gap-1.5 text-slate-600">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span>Est. Transit: {routeEstimate.durationText}</span>
              </div>
            </div>
          )}

          {/* Form Fields */}
          <div className="space-y-4 text-xs">
            <div>
              <label className="font-bold text-slate-700 block mb-1">
                Preferred Pickup Date <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  type="date"
                  min={new Date().toISOString().split('T')[0]}
                  value={preferredPickupDate}
                  onChange={(e) => setPreferredPickupDate(e.target.value)}
                  required
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Required Vehicle Type
                </label>
                <select
                  value={requiredVehicleType}
                  onChange={(e) => setRequiredVehicleType(e.target.value)}
                  className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600"
                >
                  <option value="Any">Any Suitable Vehicle</option>
                  <option value="Tractor">Tractor (Local Haul)</option>
                  <option value="Mini Truck">Mini Truck (1-2 Ton)</option>
                  <option value="Pickup Truck">Pickup Truck (2-4 Ton)</option>
                  <option value="Truck">Heavy Truck (8-16 Ton)</option>
                  <option value="Refrigerated Truck">Refrigerated Truck (Cold Chain)</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Handling Conditions
                </label>
                <select
                  value={specialHandling}
                  onChange={(e) => setSpecialHandling(e.target.value)}
                  className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600"
                >
                  <option value="Standard Bulk Dry">Standard Bulk Dry</option>
                  <option value="Refrigeration Required">Refrigeration Required</option>
                  <option value="Fragile Produce">Fragile / Ripe Produce</option>
                  <option value="Moisture Sensitive">Moisture Sensitive</option>
                </select>
              </div>
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">
                Special Loading or Dispatch Instructions (Optional)
              </label>
              <textarea
                rows={2}
                value={deliveryInstructions}
                onChange={(e) => setDeliveryInstructions(e.target.value)}
                placeholder="e.g. Farm gate access via National Highway bypass. Forklift unavailable; manual labor arranged."
                className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600 placeholder:text-slate-400"
              />
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2.5 rounded-xl border border-slate-200 font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-bold transition-all shadow-sm flex items-center gap-2 disabled:opacity-50"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Broadcasting Request...</span>
                </>
              ) : (
                <>
                  <Truck className="w-4 h-4" />
                  <span>Broadcast to Transporters</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default TransportRequestModal;
