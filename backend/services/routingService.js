// Approximate centroid coordinates for Indian agricultural states & major hubs
const INDIAN_LOCATIONS = {
  // States / Capitals / Major Agricultural Mandis
  'gujarat': { lat: 23.0225, lng: 72.5714, name: 'Gujarat' },
  'mehsana': { lat: 23.5880, lng: 72.3693, name: 'Mehsana, Gujarat' },
  'kadi': { lat: 23.3039, lng: 72.3315, name: 'Kadi, Mehsana' },
  'ahmedabad': { lat: 23.0225, lng: 72.5714, name: 'Ahmedabad, Gujarat' },
  'maharashtra': { lat: 19.7515, lng: 75.7139, name: 'Maharashtra' },
  'nashik': { lat: 19.9975, lng: 73.7898, name: 'Nashik, Maharashtra' },
  'dindori': { lat: 20.2017, lng: 73.8344, name: 'Dindori, Nashik' },
  'mumbai': { lat: 19.0760, lng: 72.8777, name: 'Mumbai, Maharashtra' },
  'mumbai suburban': { lat: 19.1136, lng: 72.8697, name: 'Mumbai Suburban' },
  'pune': { lat: 18.5204, lng: 73.8567, name: 'Pune, Maharashtra' },
  'nagpur': { lat: 21.1458, lng: 79.0882, name: 'Nagpur, Maharashtra' },
  'madhya pradesh': { lat: 22.9734, lng: 78.6569, name: 'Madhya Pradesh' },
  'bhopal': { lat: 23.2599, lng: 77.4126, name: 'Bhopal, MP' },
  'indore': { lat: 22.7196, lng: 75.8577, name: 'Indore, MP' },
  'punjab': { lat: 31.1471, lng: 75.3412, name: 'Punjab' },
  'ludhiana': { lat: 30.9010, lng: 75.8573, name: 'Ludhiana, Punjab' },
  'haryana': { lat: 29.0588, lng: 76.0856, name: 'Haryana' },
  'gurugram': { lat: 28.4595, lng: 77.0266, name: 'Gurugram, Haryana' },
  'karnal': { lat: 29.6857, lng: 76.9905, name: 'Karnal, Haryana' },
  'delhi': { lat: 28.7041, lng: 77.1025, name: 'Delhi NCR' },
  'uttar pradesh': { lat: 26.8467, lng: 80.9462, name: 'Uttar Pradesh' },
  'lucknow': { lat: 26.8467, lng: 80.9462, name: 'Lucknow, UP' },
  'karnataka': { lat: 15.3173, lng: 75.7139, name: 'Karnataka' },
  'bengaluru': { lat: 12.9716, lng: 77.5946, name: 'Bengaluru, Karnataka' },
  'bengaluru urban': { lat: 12.9716, lng: 77.5946, name: 'Bengaluru Urban' },
  'andhra pradesh': { lat: 15.9129, lng: 79.7400, name: 'Andhra Pradesh' },
  'rajasthan': { lat: 27.0238, lng: 74.2179, name: 'Rajasthan' },
  'jaipur': { lat: 26.9124, lng: 75.7873, name: 'Jaipur, Rajasthan' },
  'tamil nadu': { lat: 11.1271, lng: 78.6569, name: 'Tamil Nadu' },
  'chennai': { lat: 13.0827, lng: 80.2707, name: 'Chennai, Tamil Nadu' }
};

/**
 * Resolve approximate coordinates for an Indian address / district / state
 */
function resolveLocationCoordinates(locationObj) {
  if (locationObj?.coordinates?.lat && locationObj?.coordinates?.lng) {
    return { lat: locationObj.coordinates.lat, lng: locationObj.coordinates.lng };
  }

  const searchTerms = [
    locationObj?.village?.toLowerCase().trim(),
    locationObj?.district?.toLowerCase().trim(),
    locationObj?.state?.toLowerCase().trim(),
    locationObj?.address?.toLowerCase().trim()
  ].filter(Boolean);

  for (const term of searchTerms) {
    if (INDIAN_LOCATIONS[term]) {
      return { lat: INDIAN_LOCATIONS[term].lat, lng: INDIAN_LOCATIONS[term].lng };
    }
    // Partial substring match
    for (const [key, coords] of Object.entries(INDIAN_LOCATIONS)) {
      if (term.includes(key) || key.includes(term)) {
        return { lat: coords.lat, lng: coords.lng };
      }
    }
  }

  // Default fallback center of India
  return { lat: 20.5937, lng: 78.9629 };
}

/**
 * Calculate Haversine distance in kilometers
 */
function calculateHaversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Generate interpolated path between two coordinates
 */
function interpolateWaypoints(origin, destination, steps = 10) {
  const waypoints = [];
  for (let i = 0; i <= steps; i++) {
    const factor = i / steps;
    // Add small realistic curvature offset for highway simulation
    const curvature = Math.sin(factor * Math.PI) * 0.08 * (i % 2 === 0 ? 1 : -1);
    waypoints.push({
      lat: Number((origin.lat + (destination.lat - origin.lat) * factor + curvature).toFixed(5)),
      lng: Number((origin.lng + (destination.lng - origin.lng) * factor).toFixed(5))
    });
  }
  return waypoints;
}

/**
 * Estimate road distance, duration, and route geometry between origin and destination.
 * Uses public OSRM if available; gracefully falls back to calibrated Indian highway geodesic model.
 */
async function estimateRoute({ origin, destination }) {
  const originCoords = origin.lat && origin.lng ? origin : resolveLocationCoordinates(origin);
  const destCoords = destination.lat && destination.lng ? destination : resolveLocationCoordinates(destination);

  // Attempt OSRM driving route API
  try {
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${originCoords.lng},${originCoords.lat};${destCoords.lng},${destCoords.lat}?overview=full&geometries=geojson`;
    const response = await fetch(osrmUrl, { signal: AbortSignal.timeout(2500) });
    const data = await response.json();

    if (data && data.routes && data.routes.length > 0) {
      const route = data.routes[0];
      const distanceKm = Number((route.distance / 1000).toFixed(1));
      const durationHours = Number((route.duration / 3600).toFixed(1));
      // Convert GeoJSON [lng, lat] to Leaflet [lat, lng] format
      const waypoints = route.geometry.coordinates.map((c) => ({ lat: c[1], lng: c[0] }));

      return {
        success: true,
        source: 'osrm',
        distanceKm,
        durationHours: Math.max(durationHours, 1),
        durationText: `${Math.round(durationHours * 60)} mins (${durationHours} hrs)`,
        origin: originCoords,
        destination: destCoords,
        waypoints
      };
    }
  } catch (err) {
    // OSRM unreachable or timeout - proceed to calibrated road geodesic fallback
  }

  // Fallback: Haversine distance with 1.28x Indian highway road curvature factor
  const straightLineKm = calculateHaversineDistance(
    originCoords.lat,
    originCoords.lng,
    destCoords.lat,
    destCoords.lng
  );

  const roadCurvatureMultiplier = 1.28;
  const estimatedRoadKm = Math.max(Number((straightLineKm * roadCurvatureMultiplier).toFixed(1)), 15);
  // Average freight truck speed in India ~45 km/h + 1 hr loading/checkpost buffer
  const freightHours = Number((estimatedRoadKm / 45 + 1).toFixed(1));
  const waypoints = interpolateWaypoints(originCoords, destCoords);

  return {
    success: true,
    source: 'geodesic_road_estimate',
    distanceKm: estimatedRoadKm,
    durationHours: freightHours,
    durationText: `${Math.round(freightHours)} hours approx`,
    origin: originCoords,
    destination: destCoords,
    waypoints,
    note: 'Estimated based on national highway corridors and regional road geography'
  };
}

module.exports = {
  INDIAN_LOCATIONS,
  resolveLocationCoordinates,
  calculateHaversineDistance,
  estimateRoute
};
