/* ---------------------------------------------------------
   HELPERS – Haversine distance + safe lat/lon movement
--------------------------------------------------------- */

function distanceKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;

    const A =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1 * Math.PI / 180) *
        Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLon / 2) ** 2;

    return 2 * R * Math.asin(Math.sqrt(A));
}

// Bezpieczne przesunięcie lat/lon
function moveLatLon(lat, lon, courseDeg, distKm) {
    const br = courseDeg * Math.PI / 180;
    const dLat = (distKm / 111) * Math.cos(br);

    const cosLat = Math.cos(lat * Math.PI / 180);
    const safeCos = Math.abs(cosLat) < 0.01 ? 0.01 : cosLat;

    const dLon = (distKm / (111 * safeCos)) * Math.sin(br);

    return {
        lat: lat + dLat,
        lon: lon + dLon
    };
}

/* ---------------------------------------------------------
   SAFE MGRS converter
--------------------------------------------------------- */

function safeToMGRS(lat, lon) {
    try {
        return mgrs.forward([lon, lat], 5);
    } catch (e) {
        return "---";
    }
}
