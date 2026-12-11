import React, { useState, useEffect } from 'react';
import { logisticsService } from '../../services/logisticsService';
import { TransportRouteMap } from './TransportRouteMap';
import { TransportRequestModal } from './TransportRequestModal';
import { formatCurrency, formatDate, formatDateTime } from '../../utils/formatters';
import {
  Truck,
  Package,
  Calendar,
  MapPin,
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
  ShieldCheck,
  Phone,
  Navigation,
  Ban
} from 'lucide-react';

const STATUS_STEPS = [
  { id: 'TRANSPORTER_ASSIGNED', label: 'Carrier Assigned' },
  { id: 'PICKUP_PENDING', label: 'Pickup Pending' },
  { id: 'PICKED_UP', label: 'Produce Picked Up' },
  { id: 'IN_TRANSIT', label: 'In Transit' },
  { id: 'DELIVERED', label: 'Delivered at Mandi' },
  { id: 'DELIVERY_CONFIRMED', label: 'Delivery Confirmed' }
];

export const OrderLogisticsSection = ({ order, currentUser, onOrderUpdated }) => {
  const [transportRequest, setTransportRequest] = useState(null);
  const [quotations, setQuotations] = useState([]);
  const [delivery, setDelivery] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [matchingTransporters, setMatchingTransporters] = useState([]);
  const [routeEstimate, setRouteEstimate] = useState(null);

  const isBuyer = currentUser?.role === 'buyer' || order?.buyerId?._id === currentUser?._id;
  const isFarmer = currentUser?.role === 'farmer' || order?.farmerId?._id === currentUser?._id;
  const isAdmin = currentUser?.role === 'admin';
  const isOrderConfirmed =
    order?.status === 'CONFIRMED' || order?.status === 'ACCEPTED';

  useEffect(() => {
    if (order?._id) {
      fetchLogisticsData();
    }
  }, [order?._id]);

  const fetchLogisticsData = async () => {
    try {
      setLoading(true);
      setError('');
      setTransportRequest(null);
      setQuotations([]);
      setDelivery(null);
      setMatchingTransporters([]);
      setRouteEstimate(null);

      // 1. Fetch active (non-cancelled) transport requests for this order
      const res = await logisticsService.getTransportRequests({ orderId: order._id });
      if (res.success && res.data.requests?.length > 0) {
        const activeReq =
          res.data.requests.find((r) => r.status !== 'CANCELLED') || null;
        if (activeReq) {
          setTransportRequest(activeReq);

          // Fetch quotations for this request
          const quoteRes = await logisticsService.getQuotationsForRequest(activeReq._id);
          if (quoteRes.success) {
            setQuotations(quoteRes.data.quotations || []);
          }

          // If request is open, fetch matching transporters & route estimate
          if (activeReq.status === 'REQUESTED' || activeReq.status === 'QUOTATIONS_RECEIVED') {
            try {
              const matchRes = await logisticsService.getMatchingTransporters(activeReq._id);
              if (matchRes.success && matchRes.data) {
                setMatchingTransporters(matchRes.data.matchingTransporters || []);
                setRouteEstimate(matchRes.data.routeEstimate || null);
              }
            } catch (e) {
              // Non-critical
            }
          }
        }
      }

      // 2. Fetch active (non-cancelled) delivery record if order is in delivery phase
      const deliveryRes = await logisticsService.getDeliveries({ orderId: order._id });
      if (deliveryRes.success && deliveryRes.data.deliveries?.length > 0) {
        const activeDel =
          deliveryRes.data.deliveries.find((d) => d.currentStatus !== 'CANCELLED') ||
          deliveryRes.data.deliveries[0];
        setDelivery(activeDel);

        // Fetch full populated delivery with timeline
        if (activeDel?._id) {
          try {
            const fullDelRes = await logisticsService.getDeliveryById(activeDel._id);
            if (fullDelRes.success && fullDelRes.data) {
              setDelivery(fullDelRes.data);
            }
          } catch (e) {
            // Fallback to summary delivery
          }
        }
      }
    } catch (err) {
      console.warn('[OrderLogisticsSection] Fetch notice:', err.message);
      setError('Could not load freight logistics information.');
    } finally {
      setLoading(false);
    }
  };

  const handleAcceptQuote = async (quotationId) => {
    try {
      setActionLoading(true);
      const res = await logisticsService.acceptQuotation(quotationId);
      if (res.success) {
        await fetchLogisticsData();
        if (onOrderUpdated) onOrderUpdated();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to accept quotation.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRejectQuote = async (quotationId) => {
    if (!window.confirm('Reject this transporter quotation?')) return;
    try {
      setActionLoading(true);
      const res = await logisticsService.rejectQuotation(quotationId);
      if (res.success) {
        await fetchLogisticsData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to reject quotation.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCancelRequest = async () => {
    if (!transportRequest) return;
    if (!window.confirm('Cancel this open transportation request? Pending bids will be withdrawn.')) {
      return;
    }
    try {
      setActionLoading(true);
      const res = await logisticsService.cancelTransportRequest(
        transportRequest._id,
        'Cancelled by order party'
      );
      if (res.success) {
        await fetchLogisticsData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to cancel transport request.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmDelivery = async () => {
    if (!delivery) return;
    try {
      setActionLoading(true);
      const res = await logisticsService.updateDeliveryStatus(delivery._id, {
        status: 'DELIVERY_CONFIRMED',
        notes: `Produce verified and delivery confirmed by ${currentUser?.fullName || 'Consignee'}`
      });
      if (res.success) {
        await fetchLogisticsData();
        if (onOrderUpdated) onOrderUpdated();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to confirm delivery.');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-xs animate-pulse space-y-4">
        <div className="h-4 bg-slate-100 rounded-md w-1/4" />
        <div className="h-20 bg-slate-50 rounded-2xl" />
      </div>
    );
  }

  // CASE 1: No active transport request yet
  if (!transportRequest && !delivery) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
              <Truck className="w-5 h-5 text-amber-700" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Farm Transport & Freight Logistics</h3>
              <p className="text-xs text-slate-500">Arrange verified carrier transit directly from farm gate</p>
            </div>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 uppercase">
            No Carrier Requested
          </span>
        </div>

        <div className="p-5 bg-gradient-to-r from-amber-50/70 to-yellow-50/50 rounded-2xl border border-amber-200/60 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="space-y-1">
            <h4 className="text-xs font-bold text-amber-950">
              Need transport for {order?.agreedQuantity || order?.requestedQuantity} {order?.unit} of produce?
            </h4>
            <p className="text-xs text-amber-800/80 leading-relaxed max-w-lg">
              Broadcast this shipment to verified regional transporters, receive competitive freight bids, and monitor pickup-to-mandi transit with tamper-evident blockchain verification.
            </p>
          </div>
          <button
            onClick={() => setIsModalOpen(true)}
            disabled={!isOrderConfirmed}
            className={`px-5 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 shrink-0 transition-all shadow-xs ${
              isOrderConfirmed
                ? 'bg-amber-700 hover:bg-amber-800 text-white shadow-amber-900/10'
                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
            }`}
          >
            <Truck className="w-4 h-4" />
            <span>Request Transportation</span>
          </button>
        </div>

        {!isOrderConfirmed && (
          <p className="text-[11px] text-slate-400 italic">
            * Transportation requests can be created once order terms are agreed and confirmed (before final order completion).
          </p>
        )}

        <TransportRequestModal
          order={order}
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          onRequestCreated={() => fetchLogisticsData()}
        />
      </div>
    );
  }

  const currentStepIndex = delivery
    ? STATUS_STEPS.findIndex((s) => s.id === delivery.currentStatus)
    : -1;

  const canCancelRequest =
    transportRequest &&
    ['REQUESTED', 'QUOTATIONS_RECEIVED'].includes(transportRequest.status) &&
    (transportRequest.requestedBy?._id === currentUser?._id ||
      transportRequest.requestedBy === currentUser?._id ||
      isAdmin);

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-xs space-y-6">
      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
            <Truck className="w-5 h-5 text-amber-700" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Logistics Consignment • {delivery?.deliveryNumber || transportRequest?.requestNumber}
              </h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 uppercase tracking-wider">
                {delivery?.currentStatus || transportRequest?.status}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {transportRequest?.cropName} • {transportRequest?.quantity} {transportRequest?.unit} (
              {transportRequest?.specialHandling})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {canCancelRequest && (
            <button
              onClick={handleCancelRequest}
              disabled={actionLoading}
              className="px-3 py-1 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 rounded-xl text-[11px] font-bold flex items-center gap-1 transition-colors"
            >
              <Ban className="w-3.5 h-3.5" />
              <span>Cancel Request</span>
            </button>
          )}
          <div className="flex items-center gap-1.5 px-3 py-1 bg-emerald-50 border border-emerald-200/80 rounded-xl text-[11px] font-bold text-emerald-800">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Blockchain Audit Linked</span>
          </div>
        </div>
      </div>

      {/* CASE 2: Active Delivery Workflow (Assigned to Transporter) */}
      {delivery ? (
        <div className="space-y-6">
          {/* Status Stepper */}
          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/90">
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
              {STATUS_STEPS.map((step, idx) => {
                const isPassed = idx <= currentStepIndex;
                const isCurrent = idx === currentStepIndex;
                return (
                  <div key={step.id} className="flex flex-col items-center text-center space-y-1">
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
                        isPassed ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-400'
                      } ${isCurrent ? 'ring-4 ring-emerald-500/20' : ''}`}
                    >
                      {isPassed ? <CheckCircle className="w-4 h-4" /> : idx + 1}
                    </div>
                    <span
                      className={`text-[10px] font-semibold leading-tight ${
                        isCurrent
                          ? 'text-emerald-800 font-bold'
                          : isPassed
                          ? 'text-slate-700'
                          : 'text-slate-400'
                      }`}
                    >
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Assigned Transporter & Vehicle Card */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 bg-white border border-slate-200/90 rounded-2xl shadow-xs space-y-3">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Assigned Carrier & Driver
              </span>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-800 font-bold flex items-center justify-center text-sm">
                  {delivery.transporterId?.fullName?.charAt(0) || 'T'}
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs font-bold text-slate-900 truncate">
                    {delivery.transporterId?.fullName}
                  </h4>
                  <p className="text-[11px] text-slate-500 truncate">
                    {delivery.vehicleDetails?.vehicleType} • {delivery.vehicleDetails?.vehicleNumber}
                  </p>
                </div>
              </div>
              <div className="pt-2 border-t border-slate-100 flex items-center gap-4 text-xs text-slate-600">
                <div className="flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  <span>{delivery.transporterId?.phone}</span>
                </div>
                <div className="flex items-center gap-1.5 font-bold text-slate-800">
                  <span>Freight: {formatCurrency(delivery.pricing?.totalPrice)}</span>
                </div>
              </div>
            </div>

            {/* Confirm Delivery Action (For Buyer/Farmer/Admin) */}
            <div className="p-4 bg-slate-50 border border-slate-200/90 rounded-2xl flex flex-col justify-between space-y-3">
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Consignment Status Action
                </span>
                <p className="text-xs text-slate-600 mt-1">
                  {delivery.currentStatus === 'DELIVERED'
                    ? 'Consignment has arrived at the destination depot. Please inspect produce and confirm receipt.'
                    : delivery.currentStatus === 'DELIVERY_CONFIRMED'
                    ? 'Produce delivery verified and fulfilled. Contract successfully completed.'
                    : 'Carrier is en route. Status updates are immutably signed to the blockchain audit log.'}
                </p>
              </div>

              {delivery.currentStatus === 'DELIVERED' && (isBuyer || isFarmer || isAdmin) && (
                <button
                  onClick={handleConfirmDelivery}
                  disabled={actionLoading}
                  className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center justify-center gap-2"
                >
                  <CheckCircle className="w-4 h-4" />
                  <span>Confirm Receipt & Complete Delivery</span>
                </button>
              )}
            </div>
          </div>

          {/* Delivery Timeline */}
          {delivery.statusHistory && delivery.statusHistory.length > 0 && (
            <div className="p-4 bg-slate-50/80 rounded-2xl border border-slate-200/80 space-y-3">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                Delivery Milestone Timeline
              </span>
              <div className="space-y-3">
                {delivery.statusHistory.map((entry, idx) => (
                  <div key={entry._id || idx} className="flex items-start gap-3 text-xs">
                    <div className="mt-1 w-2.5 h-2.5 rounded-full bg-emerald-600 shrink-0 ring-4 ring-emerald-100" />
                    <div className="flex-1 bg-white p-3 rounded-xl border border-slate-200/80">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">{entry.status}</span>
                        <span className="text-[11px] text-slate-400">
                          {formatDateTime(entry.timestamp)}
                        </span>
                      </div>
                      {entry.notes && (
                        <p className="text-slate-600 mt-1">{entry.notes}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-3 mt-1.5 text-[11px] text-slate-400">
                        <span className="capitalize">
                          Updated by {entry.updatedBy?.fullName || entry.role} ({entry.role})
                        </span>
                        {entry.location?.name && (
                          <span className="inline-flex items-center gap-1 text-indigo-600 font-medium">
                            <MapPin className="w-3 h-3" />
                            {entry.location.name}
                            {entry.location.latitude && entry.location.longitude
                              ? ` (${entry.location.latitude}, ${entry.location.longitude})`
                              : ''}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Interactive Route Map */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Transit Route & Farm Provenance Map
              </span>
              <span className="text-xs text-slate-500 font-medium">
                {delivery.pricing?.estimatedDistance} km estimated haul
              </span>
            </div>
            <TransportRouteMap
              origin={delivery.pickupDetails}
              destination={delivery.deliveryDetails}
              distanceKm={delivery.pricing?.estimatedDistance}
              durationText={delivery.pricing?.estimatedDeliveryTime}
              height="280px"
            />
          </div>
        </div>
      ) : (
        /* CASE 3: Request is OPEN, displaying Quotations & Matching Carriers */
        <div className="space-y-6">
          {/* Request Highlights */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-slate-50 rounded-2xl border border-slate-200/80 text-xs">
            <div>
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Pickup Date</span>
              <p className="font-semibold text-slate-800 mt-0.5">
                {formatDate(transportRequest.preferredPickupDate)}
              </p>
            </div>
            <div>
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Vehicle Requirement</span>
              <p className="font-semibold text-slate-800 mt-0.5">{transportRequest.requiredVehicleType}</p>
            </div>
            <div>
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Handling Condition</span>
              <p className="font-semibold text-slate-800 mt-0.5">{transportRequest.specialHandling}</p>
            </div>
          </div>

          {/* Estimated Route Map */}
          {routeEstimate && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Navigation className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Estimated Pickup-to-Delivery Corridor</span>
                </span>
                <span className="text-[11px] text-slate-500 font-medium">
                  Source: {routeEstimate.source === 'osrm' ? 'OSRM Driving Route' : 'Highway Geodesic Estimate'}
                </span>
              </div>
              <TransportRouteMap
                origin={{ ...transportRequest.pickupLocation, coordinates: routeEstimate.origin }}
                destination={{ ...transportRequest.deliveryLocation, coordinates: routeEstimate.destination }}
                waypoints={routeEstimate.waypoints || []}
                distanceKm={routeEstimate.distanceKm}
                durationText={routeEstimate.durationText}
                height="240px"
              />
            </div>
          )}

          {/* Quotation Comparison Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                <span>Received Transporter Quotations</span>
                <span className="px-2 py-0.5 bg-amber-100 text-amber-800 text-[10px] font-bold rounded-full">
                  {quotations.length}
                </span>
              </h4>
            </div>

            {quotations.length === 0 ? (
              <div className="p-5 text-center bg-slate-50 border border-dashed border-slate-200 rounded-2xl text-xs text-slate-500 space-y-1">
                <Clock className="w-5 h-5 text-slate-400 mx-auto" />
                <p className="font-semibold text-slate-700">Awaiting transporter bids...</p>
                <p className="text-[11px] text-slate-400">
                  Regional carriers matching your {transportRequest.quantityInQuintals} quintal cargo have been notified.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {quotations.map((quote) => (
                  <div
                    key={quote._id}
                    className={`p-4 bg-white border rounded-2xl shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all ${
                      quote.status === 'PENDING'
                        ? 'border-slate-200/90 hover:border-amber-400/80'
                        : 'border-slate-100 opacity-75'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h5 className="font-bold text-xs text-slate-900">
                          {quote.transporterId?.fullName}
                        </h5>
                        <span className="px-2 py-0.5 bg-slate-100 text-slate-600 text-[10px] font-bold rounded-md">
                          {quote.vehicleDetails?.vehicleType} ({quote.vehicleDetails?.vehicleNumber})
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            quote.status === 'ACCEPTED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : quote.status === 'REJECTED' || quote.status === 'WITHDRAWN'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {quote.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Capacity: {quote.vehicleDetails?.capacityInQuintals} quintal • Route:{' '}
                        {quote.estimatedDistance} km ({quote.estimatedDeliveryTime}) • Base:{' '}
                        {formatCurrency(quote.quotedPrice)}
                        {quote.additionalCharges > 0 ? ` + Extras: ${formatCurrency(quote.additionalCharges)}` : ''}
                      </p>
                      {quote.notes && (
                        <p className="text-xs text-slate-600 italic">"{quote.notes}"</p>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0 justify-between sm:justify-end">
                      <div className="text-right">
                        <span className="text-[10px] font-bold text-slate-400 uppercase block">Total Freight</span>
                        <span className="text-base font-extrabold text-amber-900">
                          {formatCurrency(quote.totalPrice)}
                        </span>
                      </div>

                      {quote.status === 'PENDING' && (isBuyer || isFarmer || isAdmin) && (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleRejectQuote(quote._id)}
                            disabled={actionLoading}
                            className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs rounded-xl border border-rose-200 transition-colors flex items-center gap-1"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Reject</span>
                          </button>
                          <button
                            onClick={() => handleAcceptQuote(quote._id)}
                            disabled={actionLoading}
                            className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5"
                          >
                            <CheckCircle className="w-3.5 h-3.5" />
                            <span>Accept & Book</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Matching Transporters Directory Preview */}
          {matchingTransporters.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                <span>Eligible Capacity-Matched Transporters</span>
                <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-bold rounded-full">
                  {matchingTransporters.length}
                </span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {matchingTransporters.map((item) => {
                  const tp = item.transporter;
                  return (
                    <div
                      key={tp._id}
                      className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-2xl text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 truncate">
                          {tp.companyOrIndividualName || tp.userId?.fullName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                            item.servesRoute
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {item.servesRoute ? 'Route Covered' : 'Nearby Fleet'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        {tp.vehicleType} ({tp.vehicleNumber}) • Payload: {tp.capacityInQuintals} Q
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Est. Benchmark Rate: <strong>{formatCurrency(item.suggestedPrice)}</strong> ({item.estimatedDistanceKm} km)
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default OrderLogisticsSection;
