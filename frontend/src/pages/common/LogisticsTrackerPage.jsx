import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import useAuth from '../../hooks/useAuth';
import { logisticsService } from '../../services/logisticsService';
import { TransportRouteMap } from '../../components/logistics/TransportRouteMap';
import { formatCurrency, formatDate } from '../../utils/formatters';
import {
  Truck,
  Package,
  RefreshCw,
  ArrowRight,
  CheckCircle,
  Clock,
  MapPin
} from 'lucide-react';

export const LogisticsTrackerPage = () => {
  const { user } = useAuth();
  const [requests, setRequests] = useState([]);
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('deliveries');

  const baseOrderPath =
    user?.role === 'farmer' ? '/dashboard/farmer/orders' : '/dashboard/buyer/orders';

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [reqRes, delRes] = await Promise.all([
        logisticsService.getTransportRequests(),
        logisticsService.getDeliveries()
      ]);
      if (reqRes.success) setRequests(reqRes.data.requests || []);
      if (delRes.success) setDeliveries(delRes.data.deliveries || []);
    } catch (err) {
      console.warn('[LogisticsTrackerPage] Fetch error:', err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              Freight & Delivery Logistics
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-amber-100 text-amber-800 tracking-wider">
              V4 Live
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Monitor carrier bids, dispatch routes, and live consignment milestones across your agricultural orders.
          </p>
        </div>

        <button
          onClick={fetchData}
          className="px-4 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setActiveTab('deliveries')}
          className={`px-4 py-2 rounded-xl font-bold text-xs transition-all flex items-center gap-2 ${
            activeTab === 'deliveries'
              ? 'bg-amber-700 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Truck className="w-4 h-4" />
          <span>Active & Past Deliveries ({deliveries.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('requests')}
          className={`px-4 py-2 rounded-xl font-bold text-xs transition-all flex items-center gap-2 ${
            activeTab === 'requests'
              ? 'bg-amber-700 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>Transport Requests ({requests.length})</span>
        </button>
      </div>

      {loading ? (
        <div className="p-8 text-center bg-white rounded-3xl border border-slate-200 text-xs text-slate-400">
          Loading logistics records...
        </div>
      ) : activeTab === 'deliveries' ? (
        deliveries.length === 0 ? (
          <div className="p-10 text-center bg-white rounded-3xl border border-slate-200 space-y-2">
            <Truck className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="text-sm font-bold text-slate-800">No Active Deliveries</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Open a confirmed order from your orders list to request transportation and book a carrier.
            </p>
            <Link
              to={baseOrderPath}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white text-xs font-bold rounded-xl mt-2"
            >
              <span>Go to Orders</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {deliveries.map((del) => (
              <div
                key={del._id}
                className="bg-white rounded-3xl border border-slate-200/90 p-5 shadow-xs space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-sm text-slate-900">
                        {del.deliveryNumber} • {del.cropName} ({del.quantity} {del.unit})
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                        {del.currentStatus}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Order #{del.orderNumber} • Carrier: {del.transporterId?.fullName} (
                      {del.vehicleDetails?.vehicleType} {del.vehicleDetails?.vehicleNumber}) • Freight:{' '}
                      <strong>{formatCurrency(del.pricing?.totalPrice)}</strong>
                    </p>
                  </div>

                  <Link
                    to={`${baseOrderPath}/${del.orderId?._id || del.orderId}`}
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5"
                  >
                    <span>Manage & Verify</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                <TransportRouteMap
                  origin={del.pickupDetails}
                  destination={del.deliveryDetails}
                  distanceKm={del.pricing?.estimatedDistance}
                  durationText={del.pricing?.estimatedDeliveryTime}
                  height="220px"
                />
              </div>
            ))}
          </div>
        )
      ) : requests.length === 0 ? (
        <div className="p-10 text-center bg-white rounded-3xl border border-slate-200 space-y-2">
          <Package className="w-8 h-8 text-slate-300 mx-auto" />
          <h3 className="text-sm font-bold text-slate-800">No Transportation Requests</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Once an order is confirmed, click "Request Transportation" inside the order detail page to invite bids from nearby transporters.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {requests.map((req) => (
            <div
              key={req._id}
              className="bg-white rounded-3xl border border-slate-200/90 p-5 shadow-xs space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-800 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200/60">
                  {req.requestNumber}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                  {req.status}
                </span>
              </div>
              <div>
                <h4 className="font-bold text-sm text-slate-900">
                  {req.quantity} {req.unit} {req.cropName}
                </h4>
                <p className="text-xs text-slate-500">
                  {req.pickupLocation?.district}, {req.pickupLocation?.state} →{' '}
                  {req.deliveryLocation?.district}, {req.deliveryLocation?.state}
                </p>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                <span className="text-slate-500">
                  Pickup: {formatDate(req.preferredPickupDate)} • Quotes: <strong>{req.quotationCount || 0}</strong>
                </span>
                <Link
                  to={`${baseOrderPath}/${req.orderId?._id || req.orderId}`}
                  className="font-bold text-amber-700 hover:text-amber-800 inline-flex items-center gap-1"
                >
                  <span>View Quotes</span>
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

export default LogisticsTrackerPage;
