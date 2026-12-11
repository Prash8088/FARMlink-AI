import React from 'react';
import { Link } from 'react-router-dom';
import { TransportRouteMap } from '../logistics/TransportRouteMap';
import { formatCurrency } from '../../utils/formatters';
import {
  Sparkles,
  MapPin,
  Truck,
  AlertTriangle,
  Info,
  ArrowRight,
  Navigation
} from 'lucide-react';

export const LogisticsRecommendation = ({ optimization, loading = false }) => {
  if (loading) {
    return <div className="h-72 bg-slate-200/70 rounded-3xl animate-pulse" />;
  }

  if (!optimization) return null;

  if (optimization.insufficientData || !optimization.bestOption) {
    return (
      <div className="p-6 rounded-3xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h3 className="font-extrabold text-sm">Definitive Profit Recommendation Unavailable</h3>
          <p>{optimization.message || 'Insufficient market prediction or verified transport data to produce an optimization recommendation.'}</p>
        </div>
      </div>
    );
  }

  const best = optimization.bestOption;
  const route = optimization.bestRouteInfo;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Recommendation Summary Card */}
      <div className="bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-950 rounded-3xl p-6 text-white shadow-md flex flex-col justify-between space-y-5">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Best Net-Profit Logistics Plan</span>
            </span>
            <span className="text-[11px] text-slate-300 font-semibold">
              Evaluated {optimization.totalCombinationsEvaluated} valid options
            </span>
          </div>

          <div>
            <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              Sell in {best.market} ({best.district})
            </h3>
            <p className="text-xs text-slate-300 mt-1 flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                Via <strong>{best.transporterName}</strong> ({best.vehicleType} • {best.capacityInQuintals} qtl capacity)
              </span>
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-2xl bg-white/10 border border-white/10">
              <span className="text-[10px] uppercase font-bold text-emerald-300 block">Est. Net Profit</span>
              <span className="text-xl font-extrabold text-white">{formatCurrency(best.estimatedNetProfit)}</span>
              <span className="text-[10px] text-slate-300 block">{formatCurrency(best.profitPerQuintal)} / qtl</span>
            </div>
            <div className="p-3 rounded-2xl bg-white/10 border border-white/10">
              <span className="text-[10px] uppercase font-bold text-slate-300 block">Gross Revenue</span>
              <span className="text-lg font-extrabold text-white">{formatCurrency(best.grossRevenue)}</span>
              <span className="text-[10px] text-slate-300 block">@ {formatCurrency(best.predictedPrice)}/qtl</span>
            </div>
            <div className="p-3 rounded-2xl bg-white/10 border border-white/10">
              <span className="text-[10px] uppercase font-bold text-amber-300 block">Total Expenses</span>
              <span className="text-lg font-extrabold text-white">{formatCurrency(best.totalExpenses)}</span>
              <span className="text-[10px] text-slate-300 block">
                {best.costIsBindingQuote ? 'Binding V4 Quote' : 'V4 Route Est.'}
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 text-xs text-slate-200 leading-relaxed">
            <strong className="text-emerald-300">Why recommended: </strong>
            {optimization.explanation}
          </div>

          <div className="text-[11px] text-amber-200/90 space-y-1">
            <div>
              <strong>Forecast Uncertainty & Freshness:</strong> 80% range{' '}
              {best.lowerEstimate != null
                ? `${formatCurrency(best.lowerEstimate)} – ${formatCurrency(best.upperEstimate)}/qtl`
                : 'N/A'}{' '}
              • Reliability: <strong>{best.reliabilityCategory}</strong> • Last Obs: {best.lastObservationDate}
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="text-[10px] text-slate-400 flex items-center gap-1">
            <Info className="w-3.5 h-3.5 shrink-0" />
            <span>{(optimization.dataLimitations || [])[0]}</span>
          </div>
          <Link
            to="/dashboard/farmer/logistics"
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors"
          >
            <span>Open V4 Logistics</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Route Map Visualization (Reusing V4 Leaflet Component) */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-3 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
              <Navigation className="w-4 h-4 text-indigo-600" />
              <span>Pickup to Recommended Mandi Route Map</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {route?.available
                ? `${route.origin?.name} → ${route.destination?.name} (${route.source === 'osrm' ? 'OSRM Driving Route' : 'Verified Geodesic Road Estimate'})`
                : 'Route coordinates unavailable for requested pickup/destination pair'}
            </p>
          </div>
          {route?.available && (
            <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-bold">
              {route.distanceKm} km • {route.durationText}
            </span>
          )}
        </div>

        {route?.available ? (
          <TransportRouteMap
            origin={{ coordinates: route.origin, district: route.origin?.name, state: 'Karnataka' }}
            destination={{ coordinates: route.destination, district: best.market, state: 'Karnataka' }}
            waypoints={route.waypoints || []}
            distanceKm={route.distanceKm}
            durationText={route.durationText}
            height="310px"
          />
        ) : (
          <div className="h-64 rounded-2xl bg-slate-50 border border-dashed border-slate-300 flex flex-col items-center justify-center p-6 text-center text-xs text-slate-500 space-y-2">
            <MapPin className="w-7 h-7 text-slate-400" />
            <p className="font-bold text-slate-700">Map Route Unavailable</p>
            <p>{route?.unavailableReason || 'Route coordinates could not be verified without fabricating locations.'}</p>
          </div>
        )}
      </div>
    </div>
  );
};
