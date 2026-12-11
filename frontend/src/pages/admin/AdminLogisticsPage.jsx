import React, { useState, useEffect } from 'react';
import { logisticsService } from '../../services/logisticsService';
import { TransportRouteMap } from '../../components/logistics/TransportRouteMap';
import { formatCurrency, formatDate } from '../../utils/formatters';
import {
  Truck,
  Package,
  Layers,
  CheckCircle,
  Clock,
  Navigation,
  ShieldCheck,
  Search,
  Filter,
  RefreshCw,
  ExternalLink
} from 'lucide-react';

export const AdminLogisticsPage = () => {
  const [requests, setRequests] = useState([]);
  const [deliveries, setDeliveries] = useState([]);
  const [transporters, setTransporters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('deliveries'); // 'deliveries' | 'requests' | 'transporters'
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    fetchAdminData();
  }, []);

  const fetchAdminData = async () => {
    try {
      setLoading(true);
      const [reqRes, delRes, tpRes] = await Promise.all([
        logisticsService.getTransportRequests(),
        logisticsService.getDeliveries(),
        logisticsService.listTransporters({ availableOnly: false })
      ]);

      if (reqRes.success) setRequests(reqRes.data.requests || []);
      if (delRes.success) setDeliveries(delRes.data.deliveries || []);
      if (tpRes.success) setTransporters(tpRes.data.transporters || []);
    } catch (err) {
      console.warn('[AdminLogisticsPage] Fetch error:', err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              Logistics & Freight Oversight
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-amber-100 text-amber-800 tracking-wider">
              V4 Logistics
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Platform-wide freight request monitoring, carrier dispatch telemetry, and blockchain-audited waybills.
          </p>
        </div>

        <button
          onClick={fetchAdminData}
          className="px-4 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Records</span>
        </button>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
            <Truck className="w-5 h-5 text-amber-700" />
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Registered Transporters
            </span>
            <span className="text-lg font-black text-slate-900">{transporters.length}</span>
          </div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-800 flex items-center justify-center font-bold">
            <Package className="w-5 h-5 text-blue-700" />
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Total Freight Requests
            </span>
            <span className="text-lg font-black text-slate-900">{requests.length}</span>
          </div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
            <CheckCircle className="w-5 h-5 text-emerald-700" />
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Active / Completed Deliveries
            </span>
            <span className="text-lg font-black text-slate-900">{deliveries.length}</span>
          </div>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setActiveTab('deliveries')}
          className={`px-4 py-2 rounded-xl font-bold text-xs transition-all ${
            activeTab === 'deliveries'
              ? 'bg-amber-700 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          Deliveries ({deliveries.length})
        </button>
        <button
          onClick={() => setActiveTab('requests')}
          className={`px-4 py-2 rounded-xl font-bold text-xs transition-all ${
            activeTab === 'requests'
              ? 'bg-amber-700 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          Transport Requests ({requests.length})
        </button>
        <button
          onClick={() => setActiveTab('transporters')}
          className={`px-4 py-2 rounded-xl font-bold text-xs transition-all ${
            activeTab === 'transporters'
              ? 'bg-amber-700 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          Transporters Fleet ({transporters.length})
        </button>
      </div>

      {/* Tab 1: Deliveries Table */}
      {activeTab === 'deliveries' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-400 uppercase text-[10px] font-bold border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3.5">Delivery #</th>
                  <th className="px-5 py-3.5">Order</th>
                  <th className="px-5 py-3.5">Produce Cargo</th>
                  <th className="px-5 py-3.5">Carrier / Driver</th>
                  <th className="px-5 py-3.5">Route</th>
                  <th className="px-5 py-3.5">Freight</th>
                  <th className="px-5 py-3.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                {deliveries.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-8 text-center text-slate-400">
                      No delivery consignments found.
                    </td>
                  </tr>
                ) : (
                  deliveries.map((del) => (
                    <tr key={del._id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-5 py-4 font-bold text-slate-900">{del.deliveryNumber}</td>
                      <td className="px-5 py-4 font-semibold text-slate-800">{del.orderNumber}</td>
                      <td className="px-5 py-4">
                        {del.quantity} {del.unit} of {del.cropName}
                      </td>
                      <td className="px-5 py-4">
                        <span className="font-bold text-slate-900 block">
                          {del.transporterId?.fullName}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {del.vehicleDetails?.vehicleType} ({del.vehicleDetails?.vehicleNumber})
                        </span>
                      </td>
                      <td className="px-5 py-4 text-[11px] text-slate-500">
                        {del.pickupDetails?.district} → {del.deliveryDetails?.district}
                      </td>
                      <td className="px-5 py-4 font-bold text-slate-900">
                        {formatCurrency(del.pricing?.totalPrice)}
                      </td>
                      <td className="px-5 py-4">
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                          {del.currentStatus}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Requests Table */}
      {activeTab === 'requests' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-400 uppercase text-[10px] font-bold border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3.5">Request #</th>
                  <th className="px-5 py-3.5">Order</th>
                  <th className="px-5 py-3.5">Shipment</th>
                  <th className="px-5 py-3.5">Vehicle Required</th>
                  <th className="px-5 py-3.5">Route</th>
                  <th className="px-5 py-3.5">Pickup Date</th>
                  <th className="px-5 py-3.5">Bids</th>
                  <th className="px-5 py-3.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                {requests.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-5 py-8 text-center text-slate-400">
                      No freight requests found.
                    </td>
                  </tr>
                ) : (
                  requests.map((req) => (
                    <tr key={req._id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-5 py-4 font-bold text-slate-900">{req.requestNumber}</td>
                      <td className="px-5 py-4 font-semibold text-slate-800">{req.orderNumber}</td>
                      <td className="px-5 py-4">
                        {req.quantity} {req.unit} of {req.cropName}
                      </td>
                      <td className="px-5 py-4">{req.requiredVehicleType}</td>
                      <td className="px-5 py-4 text-[11px] text-slate-500">
                        {req.pickupLocation?.district} → {req.deliveryLocation?.district}
                      </td>
                      <td className="px-5 py-4">{formatDate(req.preferredPickupDate)}</td>
                      <td className="px-5 py-4 font-bold text-amber-800">{req.quotationCount || 0}</td>
                      <td className="px-5 py-4">
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                          {req.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Transporters Fleet */}
      {activeTab === 'transporters' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {transporters.map((tp) => (
            <div
              key={tp._id}
              className="bg-white rounded-3xl border border-slate-200/90 p-5 shadow-xs space-y-3"
            >
              <div className="flex items-center justify-between">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    tp.isAvailable
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {tp.isAvailable ? 'AVAILABLE' : 'OFFLINE'}
                </span>
                <span className="text-[11px] font-semibold text-slate-400">
                  {tp.vehicleType}
                </span>
              </div>

              <div>
                <h4 className="font-extrabold text-sm text-slate-900">
                  {tp.companyOrIndividualName || tp.userId?.fullName}
                </h4>
                <p className="text-xs text-slate-500">
                  Reg: <strong>{tp.vehicleNumber}</strong> • Payload:{' '}
                  <strong>{tp.capacityInQuintals} quintals</strong>
                </p>
              </div>

              <div className="pt-2 border-t border-slate-100 text-xs text-slate-600 space-y-1">
                <p>Driver: {tp.userId?.fullName} ({tp.userId?.phone})</p>
                <p className="text-[11px] text-slate-400">
                  Base: {tp.userId?.district}, {tp.userId?.state}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default AdminLogisticsPage;
