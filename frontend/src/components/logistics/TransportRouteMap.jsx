import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { MapPin, Navigation, Truck, Clock } from 'lucide-react';

export const TransportRouteMap = ({
  origin,
  destination,
  waypoints = [],
  distanceKm,
  durationText,
  height = '320px',
  className = ''
}) => {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);

  useEffect(() => {
    if (!mapContainerRef.current) return;

    // Fallback coordinates if none provided
    const origLat = origin?.coordinates?.lat || origin?.lat || 23.588;
    const origLng = origin?.coordinates?.lng || origin?.lng || 72.369;

    const destLat = destination?.coordinates?.lat || destination?.lat || 19.113;
    const destLng = destination?.coordinates?.lng || destination?.lng || 72.869;

    // Clean up previous map instance if it exists
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }

    try {
      const map = L.map(mapContainerRef.current, {
        center: [(origLat + destLat) / 2, (origLng + destLng) / 2],
        zoom: 7,
        zoomControl: true,
        attributionControl: false
      });

      mapInstanceRef.current = map;

      // Add OpenStreetMap base tile layer
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18
      }).addTo(map);

      // Create Custom Pickup Marker (Green)
      const pickupIcon = L.divIcon({
        className: 'custom-map-icon',
        html: `
          <div style="background-color: #059669; width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.3); border: 2.5px solid white;">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/>
              <circle cx="12" cy="10" r="3"/>
            </svg>
          </div>
        `,
        iconSize: [32, 32],
        iconAnchor: [16, 32],
        popupAnchor: [0, -32]
      });

      // Create Custom Delivery Marker (Blue)
      const deliveryIcon = L.divIcon({
        className: 'custom-map-icon',
        html: `
          <div style="background-color: #2563eb; width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.3); border: 2.5px solid white;">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <rect width="16" height="16" x="4" y="4" rx="2"/>
              <path d="M9 9h6v6H9z"/>
            </svg>
          </div>
        `,
        iconSize: [32, 32],
        iconAnchor: [16, 32],
        popupAnchor: [0, -32]
      });

      // Add Pickup Marker
      const pickupPopup = `
        <div style="font-family: sans-serif; font-size: 12px; line-height: 1.4;">
          <strong style="color: #065f46;">Farm Dispatch Point</strong><br/>
          <span>${origin?.address || origin?.district || 'Farm Location'}</span><br/>
          <span style="color: #6b7280;">${origin?.district || ''}, ${origin?.state || ''}</span>
        </div>
      `;
      L.marker([origLat, origLng], { icon: pickupIcon }).addTo(map).bindPopup(pickupPopup);

      // Add Delivery Marker
      const deliveryPopup = `
        <div style="font-family: sans-serif; font-size: 12px; line-height: 1.4;">
          <strong style="color: #1e40af;">Delivery Destination</strong><br/>
          <span>${destination?.address || destination?.district || 'Delivery Depot'}</span><br/>
          <span style="color: #6b7280;">${destination?.district || ''}, ${destination?.state || ''}</span>
        </div>
      `;
      L.marker([destLat, destLng], { icon: deliveryIcon }).addTo(map).bindPopup(deliveryPopup);

      // Draw Route Polyline
      let routePoints = [];
      if (waypoints && waypoints.length > 0) {
        routePoints = waypoints.map((w) => [w.lat, w.lng]);
      } else {
        routePoints = [
          [origLat, origLng],
          [destLat, destLng]
        ];
      }

      const polyline = L.polyline(routePoints, {
        color: '#4f46e5',
        weight: 4.5,
        opacity: 0.85,
        dashArray: waypoints.length > 0 ? null : '6, 8',
        lineJoin: 'round'
      }).addTo(map);

      // Fit map view to route bounds
      const bounds = L.latLngBounds([
        [origLat, origLng],
        [destLat, destLng],
        ...routePoints
      ]);
      map.fitBounds(bounds, { padding: [40, 40] });
    } catch (err) {
      console.warn('[TransportRouteMap] Map initialization note:', err.message);
    }

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [origin, destination, waypoints]);

  return (
    <div className={`relative rounded-2xl overflow-hidden border border-slate-200/90 shadow-xs ${className}`}>
      {/* Map Canvas */}
      <div ref={mapContainerRef} style={{ height, width: '100%', zIndex: 0 }} />

      {/* Floating Route Telemetry Pill */}
      {(distanceKm || durationText) && (
        <div className="absolute top-3 left-3 z-[1000] bg-white/95 backdrop-blur-md px-3 py-2 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4 text-xs font-semibold text-slate-800">
          {distanceKm && (
            <div className="flex items-center gap-1.5 text-indigo-700">
              <Navigation className="w-3.5 h-3.5 text-indigo-600" />
              <span>{distanceKm} km est. road trip</span>
            </div>
          )}
          {durationText && (
            <div className="flex items-center gap-1.5 text-slate-600 border-l border-slate-200 pl-3">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              <span>{durationText}</span>
            </div>
          )}
        </div>
      )}

      {/* Map Legend */}
      <div className="absolute bottom-3 right-3 z-[1000] bg-white/90 backdrop-blur-md px-2.5 py-1.5 rounded-lg border border-slate-200 shadow-xs flex items-center gap-3 text-[11px] text-slate-600">
        <div className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" />
          <span>Farm Origin</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block" />
          <span>Destination</span>
        </div>
      </div>
    </div>
  );
};

export default TransportRouteMap;
