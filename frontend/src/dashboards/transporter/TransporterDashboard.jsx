import React, { useState, useEffect } from 'react';
import useAuth from '../../hooks/useAuth';
import { logisticsService } from '../../services/logisticsService';
import { TransportRouteMap } from '../../components/logistics/TransportRouteMap';
import { StatCard } from '../../components/common/StatCard';
import { formatCurrency, formatDate, formatDateTime } from '../../utils/formatters';
import {
  Truck,
  Package,
  Layers,
  CheckCircle,
  Power,
  DollarSign,
  AlertCircle,
  Send,
  X,
  RefreshCw,
  Sliders,
  MapPin,
  Ban
} from 'lucide-react';

export const TransporterDashboard = () => {
  const { user } = useAuth();

  const [profile, setProfile] = useState(null);
  const [requests, setRequests] = useState([]);
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [activeTab, setActiveTab] = useState('requests'); // 'requests' | 'deliveries'

  // Quotation Modal state
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [quotedPrice, setQuotedPrice] = useState('');
  const [additionalCharges, setAdditionalCharges] = useState('0');
  const [estimatedDeliveryTime, setEstimatedDeliveryTime] = useState('24 hours');
  const [quoteNotes, setQuoteNotes] = useState('');
  const [submittingQuote, setSubmittingQuote] = useState(false);
  const [quoteError, setQuoteError] = useState('');

  // Status Update state for active delivery (per delivery ID)
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [deliveryInputs, setDeliveryInputs] = useState({});

  // Edit Fleet Specs Modal
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [editCompanyName, setEditCompanyName] = useState('');
  const [editVehicleType, setEditVehicleType] = useState('Pickup Truck');
  const [editVehicleNumber, setEditVehicleNumber] = useState('');
  const [editCapacity, setEditCapacity] = useState('50');
  const [editCapacityUnit, setEditCapacityUnit] = useState('quintal');
  const [editServiceStates, setEditServiceStates] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    try {
      setLoading(true);
      const [profileRes, reqRes, delRes] = await Promise.all([
        logisticsService.getMyTransporterProfile(),
        logisticsService.getTransportRequests(),
        logisticsService.getDeliveries()
      ]);

      if (profileRes.success && profileRes.data) {
        const p = profileRes.data;
        setProfile(p);
        setEditCompanyName(p.companyOrIndividualName || '');
        setEditVehicleType(p.vehicleType);
        setEditVehicleNumber(p.vehicleNumber);
        setEditCapacity(String(p.capacity || p.capacityInQuintals || 50));
        setEditCapacityUnit(p.capacityUnit || 'quintal');
        setEditServiceStates(
          (p.serviceAreas || []).map((sa) => sa.state).filter(Boolean).join(', ')
        );
      }

      if (reqRes.success && reqRes.data.requests) {
        setRequests(reqRes.data.requests);
      }

      if (delRes.success && delRes.data.deliveries) {
        setDeliveries(delRes.data.deliveries);
      }
    } catch (err) {
      console.warn('[TransporterDashboard] Data fetch notice:', err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleAvailability = async () => {
    try {
      setToggling(true);
      const res = await logisticsService.toggleAvailability(!profile?.isAvailable);
      if (res.success) {
        setProfile((prev) => ({ ...prev, isAvailable: res.data.isAvailable }));
      }
    } catch (err) {
      alert('Failed to update availability status.');
    } finally {
      setToggling(false);
    }
  };

  const handleOpenQuoteModal = (req) => {
    setSelectedRequest(req);
    const suggested = Math.max(Math.round(req.quantityInQuintals * 35 * 2.5), 1500);
    setQuotedPrice(suggested.toString());
    setAdditionalCharges('0');
    setEstimatedDeliveryTime('24 hours');
    setQuoteNotes('Direct farm-gate pickup with dedicated tarp-covered container.');
    setQuoteError('');
  };

  const handleSubmitQuote = async (e) => {
    e.preventDefault();
    if (!selectedRequest) return;
    try {
      setSubmittingQuote(true);
      setQuoteError('');
      const res = await logisticsService.submitQuotation(selectedRequest._id, {
        quotedPrice: Number(quotedPrice),
        additionalCharges: Number(additionalCharges) || 0,
        estimatedDeliveryTime,
        notes: quoteNotes
      });

      if (res.success) {
        setSelectedRequest(null);
        await fetchDashboardData();
      }
    } catch (err) {
      setQuoteError(err.response?.data?.message || 'Failed to submit quotation');
    } finally {
      setSubmittingQuote(false);
    }
  };

  const handleWithdrawQuote = async (quotationId) => {
    if (!window.confirm('Withdraw this pending freight quotation?')) return;
    try {
      setUpdatingStatus(true);
      const res = await logisticsService.withdrawQuotation(quotationId);
      if (res.success) {
        await fetchDashboardData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to withdraw quotation.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const getDeliveryInput = (deliveryId) =>
    deliveryInputs[deliveryId] || { notes: '', locationName: '', lat: '', lng: '' };

  const setDeliveryField = (deliveryId, field, value) => {
    setDeliveryInputs((prev) => ({
      ...prev,
      [deliveryId]: {
        ...getDeliveryInput(deliveryId),
        [field]: value
      }
    }));
  };

  const handleUpdateDeliveryStatus = async (deliveryId, nextStatus) => {
    const input = getDeliveryInput(deliveryId);
    const payload = {
      status: nextStatus,
      notes: input.notes?.trim() || `Dispatched and updated to ${nextStatus}`
    };

    if (input.locationName?.trim() || (input.lat && input.lng)) {
      payload.location = {
        name: input.locationName?.trim() || '',
        latitude: input.lat ? Number(input.lat) : null,
        longitude: input.lng ? Number(input.lng) : null
      };
    }

    try {
      setUpdatingStatus(true);
      const res = await logisticsService.updateDeliveryStatus(deliveryId, payload);

      if (res.success) {
        setDeliveryInputs((prev) => ({
          ...prev,
          [deliveryId]: { notes: '', locationName: '', lat: '', lng: '' }
        }));
        await fetchDashboardData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleSaveFleetProfile = async (e) => {
    e.preventDefault();
    try {
      setSavingProfile(true);
      setProfileError('');
      const parsedStates = editServiceStates
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((state) => ({
          state,
          districts: state.toLowerCase() === user?.state?.toLowerCase() ? [user?.district] : []
        }));

      const res = await logisticsService.updateTransporterProfile({
        companyOrIndividualName: editCompanyName || user?.fullName,
        vehicleType: editVehicleType,
        vehicleNumber: editVehicleNumber,
        capacity: Number(editCapacity),
        capacityUnit: editCapacityUnit,
        serviceAreas: parsedStates,
        isAvailable: profile?.isAvailable
      });

      if (res.success) {
        setProfile(res.data);
        setShowEditProfile(false);
      }
    } catch (err) {
      setProfileError(err.response?.data?.message || 'Failed to update fleet profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const activeDeliveriesCount = deliveries.filter(
    (d) => !['DELIVERY_CONFIRMED', 'CANCELLED'].includes(d.currentStatus)
  ).length;

  const completedDeliveriesCount = deliveries.filter(
    (d) => d.currentStatus === 'DELIVERY_CONFIRMED'
  ).length;

  return (
    <div className="space-y-8">
      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-amber-800 via-amber-700 to-yellow-800 rounded-3xl p-6 sm:p-8 text-white shadow-md relative overflow-hidden">
        <div className="relative z-10 max-w-3xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-900/60 text-amber-200 border border-amber-500/30 text-xs font-semibold uppercase tracking-wider mb-3">
            <Truck className="w-3.5 h-3.5 text-amber-300" />
            <span>FARMlink Logistics & Fleet Console • Version 4.0</span>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                {profile?.companyOrIndividualName || user?.fullName}
              </h2>
              <p className="mt-1 text-sm text-amber-100/90 leading-relaxed">
                Vehicle: <strong>{profile?.vehicleType || 'Truck'}</strong> • Reg:{' '}
                <strong>{profile?.vehicleNumber || 'HR-26-DQ-9042'}</strong> • Payload:{' '}
                <strong>{profile?.capacityInQuintals || 50} quintals</strong>
              </p>
              {profile?.serviceAreas?.length > 0 && (
                <p className="mt-1 text-xs text-amber-200/90">
                  Service States: {profile.serviceAreas.map((s) => s.state).join(', ')}
                </p>
              )}
            </div>

            {/* Instant Availability Toggle Switch */}
            <div className="bg-amber-900/40 backdrop-blur-sm p-3 rounded-2xl border border-amber-500/30 flex items-center gap-3 shrink-0">
              <div>
                <span className="text-[10px] font-bold text-amber-200 uppercase tracking-wider block">
                  Fleet Status
                </span>
                <span
                  className={`text-xs font-bold ${
                    profile?.isAvailable ? 'text-emerald-300' : 'text-slate-300'
                  }`}
                >
                  {profile?.isAvailable ? 'ONLINE & AVAILABLE' : 'OFFLINE'}
                </span>
              </div>
              <button
                onClick={handleToggleAvailability}
                disabled={toggling}
                className={`p-2.5 rounded-xl font-bold transition-all shadow-sm flex items-center gap-1.5 text-xs ${
                  profile?.isAvailable
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-slate-700 hover:bg-slate-600 text-slate-200'
                }`}
              >
                <Power className="w-4 h-4" />
                <span>{profile?.isAvailable ? 'Go Offline' : 'Go Online'}</span>
              </button>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-3 text-xs">
            <button
              onClick={() => setShowEditProfile(true)}
              className="px-4 py-2 bg-white text-amber-950 font-bold rounded-xl hover:bg-amber-50 transition-colors shadow-sm inline-flex items-center gap-1.5"
            >
              <Sliders className="w-3.5 h-3.5 text-amber-700" />
              Manage Vehicle Specs
            </button>
            <button
              onClick={fetchDashboardData}
              className="px-4 py-2 bg-amber-900/40 text-amber-100 hover:bg-amber-900/60 font-semibold rounded-xl border border-amber-400/30 transition-colors inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh Load Board
            </button>
          </div>
        </div>
      </div>

      {/* Telemetry Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-5">
        <StatCard
          title="Open Load Requests"
          value={requests.length}
          subtext="Farm shipments awaiting bids"
          icon={Package}
          color="amber"
          badgeText="Active Board"
        />
        <StatCard
          title="Active Deliveries"
          value={activeDeliveriesCount}
          subtext="Consignments in transit"
          icon={Truck}
          color="blue"
          badgeText="Live En Route"
        />
        <StatCard
          title="Completed Trips"
          value={completedDeliveriesCount}
          subtext="Verified at warehouse"
          icon={CheckCircle}
          color="emerald"
          badgeText="Waybills Confirmed"
        />
        <StatCard
          title="Fleet Capacity"
          value={`${profile?.capacityInQuintals || 50} Q`}
          subtext={profile?.vehicleType || 'Commercial Vehicle'}
          icon={Layers}
          color="purple"
          badgeText="Payload Rating"
        />
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-3 border-b border-slate-200 pb-2">
        <button
          onClick={() => setActiveTab('requests')}
          className={`px-4 py-2 rounded-xl font-bold text-xs transition-all flex items-center gap-2 ${
            activeTab === 'requests'
              ? 'bg-amber-700 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>Available Freight Requests ({requests.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('deliveries')}
          className={`px-4 py-2 rounded-xl font-bold text-xs transition-all flex items-center gap-2 ${
            activeTab === 'deliveries'
              ? 'bg-amber-700 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Truck className="w-4 h-4" />
          <span>My Assigned Deliveries ({deliveries.length})</span>
        </button>
      </div>

      {/* TAB 1: Available Freight Requests (Load Board) */}
      {activeTab === 'requests' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider">
              Regional Farm Dispatch Board
            </h3>
            <span className="text-xs text-slate-400 font-medium">
              Your fleet capacity: {profile?.capacityInQuintals || 50} quintals
            </span>
          </div>

          {loading ? (
            <div className="p-8 text-center bg-white border border-slate-200/90 rounded-3xl text-xs text-slate-400">
              Loading load board...
            </div>
          ) : requests.length === 0 ? (
            <div className="p-8 text-center bg-white border border-slate-200/90 rounded-3xl shadow-xs space-y-2">
              <Package className="w-8 h-8 text-slate-400 mx-auto" />
              <h4 className="font-bold text-slate-800 text-sm">No Open Freight Requests Right Now</h4>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Check back shortly or ensure your fleet profile is marked ONLINE to receive instant load notifications.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {requests.map((req) => {
                const myQuote = req.myQuotation;
                const isCapacitySufficient =
                  !profile || profile.capacityInQuintals >= req.quantityInQuintals;
                const isOpen = ['REQUESTED', 'QUOTATIONS_RECEIVED'].includes(req.status);

                return (
                  <div
                    key={req._id}
                    className="bg-white rounded-3xl border border-slate-200/90 p-5 shadow-xs space-y-4 hover:border-amber-400 transition-all flex flex-col justify-between"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-amber-800 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200/60">
                          {req.requestNumber}
                        </span>
                        <span className="text-[11px] font-bold text-slate-500">
                          Pickup: {formatDate(req.preferredPickupDate)}
                        </span>
                      </div>

                      <div>
                        <h4 className="text-sm font-extrabold text-slate-900">
                          {req.quantity} {req.unit} of {req.cropName} ({req.quantityInQuintals} Q)
                        </h4>
                        <p className="text-xs text-slate-500">
                          Required: {req.requiredVehicleType} • Handling: {req.specialHandling}
                        </p>
                      </div>

                      {/* Origin & Destination */}
                      <div className="grid grid-cols-2 gap-2 p-3 bg-slate-50 rounded-2xl text-xs">
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 uppercase block">
                            Farm Pickup
                          </span>
                          <p className="font-semibold text-slate-800 truncate">
                            {req.pickupLocation?.district}, {req.pickupLocation?.state}
                          </p>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 uppercase block">
                            Delivery Depot
                          </span>
                          <p className="font-semibold text-slate-800 truncate">
                            {req.deliveryLocation?.district}, {req.deliveryLocation?.state}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                      <div className="text-xs text-slate-500">
                        Bids submitted: <strong>{req.quotationCount || 0}</strong>
                      </div>

                      {myQuote && myQuote.status === 'PENDING' ? (
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl text-[11px] font-bold">
                            Quoted {formatCurrency(myQuote.totalPrice)}
                          </span>
                          <button
                            onClick={() => handleWithdrawQuote(myQuote._id)}
                            disabled={updatingStatus}
                            className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs rounded-xl border border-rose-200 flex items-center gap-1"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>Withdraw</span>
                          </button>
                        </div>
                      ) : myQuote && myQuote.status === 'ACCEPTED' ? (
                        <span className="px-3 py-1 bg-emerald-100 text-emerald-800 rounded-xl text-xs font-bold">
                          Bid Accepted ({formatCurrency(myQuote.totalPrice)})
                        </span>
                      ) : !isCapacitySufficient ? (
                        <span className="px-3 py-1 bg-slate-100 text-slate-500 rounded-xl text-[11px] font-semibold">
                          Exceeds Capacity ({req.quantityInQuintals} Q)
                        </span>
                      ) : isOpen ? (
                        <button
                          onClick={() => handleOpenQuoteModal(req)}
                          className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5"
                        >
                          <DollarSign className="w-3.5 h-3.5" />
                          <span>Submit Quotation</span>
                        </button>
                      ) : (
                        <span className="px-2.5 py-1 bg-slate-100 text-slate-600 rounded-xl text-[11px] font-bold">
                          {req.status}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: My Assigned Deliveries */}
      {activeTab === 'deliveries' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider">
              My Active & Completed Consignments
            </h3>
            <span className="text-xs text-slate-400 font-medium">
              Update transit milestones directly to the blockchain audit log
            </span>
          </div>

          {deliveries.length === 0 ? (
            <div className="p-8 text-center bg-white border border-slate-200/90 rounded-3xl shadow-xs space-y-2">
              <Truck className="w-8 h-8 text-slate-400 mx-auto" />
              <h4 className="font-bold text-slate-800 text-sm">No Active Deliveries Yet</h4>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Submit competitive bids on the Load Board above. Once a buyer or farmer accepts your quote, your assignment will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {deliveries.map((del) => {
                const nextActionMap = {
                  TRANSPORTER_ASSIGNED: { next: 'PICKUP_PENDING', label: 'Set Ready for Pickup' },
                  PICKUP_PENDING: { next: 'PICKED_UP', label: 'Confirm Produce Picked Up at Farm' },
                  PICKED_UP: { next: 'IN_TRANSIT', label: 'Mark Consignment In Transit' },
                  IN_TRANSIT: { next: 'DELIVERED', label: 'Mark Delivered at Mandi/Depot' }
                };
                const nextAction = nextActionMap[del.currentStatus];
                const inputState = getDeliveryInput(del._id);

                return (
                  <div
                    key={del._id}
                    className="bg-white rounded-3xl border border-slate-200/90 p-5 shadow-xs space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
                          <Truck className="w-5 h-5 text-amber-700" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-extrabold text-sm text-slate-900">
                              {del.deliveryNumber} • {del.cropName} ({del.quantity} {del.unit})
                            </h4>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 uppercase tracking-wider">
                              {del.currentStatus}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500">
                            Order #{del.orderNumber} • Agreed Freight:{' '}
                            <strong className="text-slate-800">
                              {formatCurrency(del.pricing?.totalPrice)}
                            </strong>
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Optional Checkpoint Notes & Location for Next Milestone */}
                    {nextAction && (
                      <div className="p-4 bg-emerald-50/60 border border-emerald-200/80 rounded-2xl space-y-3 text-xs">
                        <span className="font-bold text-emerald-900 uppercase text-[10px] tracking-wider block">
                          Next Milestone Update: {nextAction.next}
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                          <input
                            type="text"
                            placeholder="Optional checkpoint notes (e.g., Loaded & weighed)"
                            value={inputState.notes}
                            onChange={(e) => setDeliveryField(del._id, 'notes', e.target.value)}
                            className="sm:col-span-2 px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800"
                          />
                          <input
                            type="text"
                            placeholder="Location / Highway (optional)"
                            value={inputState.locationName}
                            onChange={(e) => setDeliveryField(del._id, 'locationName', e.target.value)}
                            className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800"
                          />
                          <button
                            onClick={() => handleUpdateDeliveryStatus(del._id, nextAction.next)}
                            disabled={updatingStatus}
                            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center justify-center gap-1.5"
                          >
                            <CheckCircle className="w-4 h-4 shrink-0" />
                            <span>{nextAction.label}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Pickup & Delivery Addresses */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-slate-50 rounded-2xl text-xs">
                      <div>
                        <span className="text-[10px] font-bold text-slate-400 uppercase block">
                          Farm Pickup (Farmer)
                        </span>
                        <p className="font-semibold text-slate-800">
                          {del.pickupDetails?.address}, {del.pickupDetails?.district}
                        </p>
                        <p className="text-slate-500 mt-0.5">
                          Contact: {del.pickupDetails?.contactPerson} ({del.pickupDetails?.contactPhone})
                        </p>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold text-slate-400 uppercase block">
                          Drop Destination (Buyer)
                        </span>
                        <p className="font-semibold text-slate-800">
                          {del.deliveryDetails?.address}, {del.deliveryDetails?.district}
                        </p>
                        <p className="text-slate-500 mt-0.5">
                          Recipient: {del.deliveryDetails?.recipientName} ({del.deliveryDetails?.recipientPhone})
                        </p>
                      </div>
                    </div>

                    {/* Timeline Preview */}
                    {del.statusHistory && del.statusHistory.length > 0 && (
                      <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/70 space-y-2 text-xs">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                          Status History ({del.statusHistory.length})
                        </span>
                        <div className="space-y-1.5">
                          {del.statusHistory.map((item, idx) => (
                            <div key={item._id || idx} className="flex items-center justify-between gap-2 text-[11px]">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-bold text-slate-800">{item.status}</span>
                                <span className="text-slate-500 truncate">{item.notes}</span>
                                {item.location?.name && (
                                  <span className="text-indigo-600 font-medium inline-flex items-center gap-0.5 shrink-0">
                                    <MapPin className="w-3 h-3" />
                                    {item.location.name}
                                  </span>
                                )}
                              </div>
                              <span className="text-slate-400 shrink-0">{formatDateTime(item.timestamp)}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Route Map Preview */}
                    <TransportRouteMap
                      origin={del.pickupDetails}
                      destination={del.deliveryDetails}
                      distanceKm={del.pricing?.estimatedDistance}
                      durationText={del.pricing?.estimatedDeliveryTime}
                      height="200px"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Quotation Submission Modal */}
      {selectedRequest && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95">
            <div className="bg-gradient-to-r from-amber-700 to-yellow-800 p-5 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <DollarSign className="w-5 h-5 text-amber-200" />
                <h3 className="font-bold text-base">Submit Freight Quotation</h3>
              </div>
              <button
                onClick={() => setSelectedRequest(null)}
                className="p-1.5 rounded-xl hover:bg-white/20 text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitQuote} className="p-6 space-y-4 text-xs">
              {quoteError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{quoteError}</span>
                </div>
              )}

              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Shipment</span>
                <p className="font-bold text-slate-900">
                  {selectedRequest.quantity} {selectedRequest.unit} of {selectedRequest.cropName}
                </p>
                <p className="text-slate-500">
                  Route: {selectedRequest.pickupLocation?.district} → {selectedRequest.deliveryLocation?.district}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Quoted Freight Price (₹) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={quotedPrice}
                    onChange={(e) => setQuotedPrice(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Additional Toll / Labor (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={additionalCharges}
                    onChange={(e) => setAdditionalCharges(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Estimated Delivery Time</label>
                <input
                  type="text"
                  value={estimatedDeliveryTime}
                  onChange={(e) => setEstimatedDeliveryTime(e.target.value)}
                  placeholder="e.g. 24 hours / 2 days"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Notes to Farmer / Buyer</label>
                <textarea
                  rows={2}
                  value={quoteNotes}
                  onChange={(e) => setQuoteNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedRequest(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingQuote}
                  className="px-5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-bold flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submittingQuote ? 'Submitting...' : 'Send Quotation'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Fleet Profile Modal */}
      {showEditProfile && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full border border-slate-200 shadow-2xl p-6 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-sm text-slate-900">Configure Vehicle & Fleet Specs</h3>
              <button onClick={() => setShowEditProfile(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>

            <form onSubmit={handleSaveFleetProfile} className="space-y-3.5 text-xs">
              {profileError && (
                <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-xl flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{profileError}</span>
                </div>
              )}

              <div>
                <label className="font-bold text-slate-700 block mb-1">Company / Fleet Name</label>
                <input
                  type="text"
                  required
                  value={editCompanyName}
                  onChange={(e) => setEditCompanyName(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Vehicle Type</label>
                <select
                  value={editVehicleType}
                  onChange={(e) => setEditVehicleType(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800"
                >
                  <option value="Tractor">Tractor</option>
                  <option value="Mini Truck">Mini Truck</option>
                  <option value="Pickup Truck">Pickup Truck</option>
                  <option value="Truck">Truck</option>
                  <option value="Refrigerated Truck">Refrigerated Truck</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Vehicle Reg Number</label>
                <input
                  type="text"
                  required
                  value={editVehicleNumber}
                  onChange={(e) => setEditVehicleNumber(e.target.value)}
                  placeholder="e.g. HR-26-DQ-9042"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold uppercase text-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Capacity</label>
                  <input
                    type="number"
                    min="0.1"
                    step="0.1"
                    required
                    value={editCapacity}
                    onChange={(e) => setEditCapacity(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-800"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Unit</label>
                  <select
                    value={editCapacityUnit}
                    onChange={(e) => setEditCapacityUnit(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800"
                  >
                    <option value="quintal">Quintal (100 kg)</option>
                    <option value="ton">Metric Ton</option>
                    <option value="kg">Kilogram (kg)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Service States (comma-separated)
                </label>
                <input
                  type="text"
                  value={editServiceStates}
                  onChange={(e) => setEditServiceStates(e.target.value)}
                  placeholder="e.g. Gujarat, Maharashtra, Haryana"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800"
                />
              </div>

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowEditProfile(false)}
                  className="px-4 py-2 border rounded-xl font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-5 py-2 bg-amber-700 hover:bg-amber-800 text-white font-bold rounded-xl"
                >
                  {savingProfile ? 'Saving...' : 'Save Specs'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default TransporterDashboard;
