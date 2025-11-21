/* =========================================================
   MAPA
========================================================= */

const map = L.map("map").setView([57.3, 19.0], 7);

L.tileLayer(
    "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png",
    { subdomains: "abcd" }
).addTo(map);

map.createPane("aircraftPane");
map.getPane("aircraftPane").style.zIndex = 9000;
map.getPane("aircraftPane").style.pointerEvents = "auto";


/* =========================================================
   GLOBAL
========================================================= */

let su24s = [];
let f16s = [];
let mig31s = [];
let rockets = [];
let awacs = null;
let active = null;

let missionTime = 0;
let timeFactor = 1;
let last = performance.now();

let plannedLine = L.polyline([], {
    color: "#ffff00",
    weight: 1,
    opacity: 0.8,
    dashArray: "4 4",
    pane: "aircraftPane"
}).addTo(map);


/* =========================================================
   KOMUNIKATY
========================================================= */

let messageStack = [];

function pushMessage(text, color = "white") {
    const box = document.getElementById("messages");

    const el = document.createElement("div");
    el.className = "msgline";
    el.style.color = color;
    el.innerText = text;

    box.prepend(el);
    messageStack.unshift(el);

    if (messageStack.length > 5) {
        const old = messageStack.pop();
        if (old) old.remove();
    }

    setTimeout(() => {
        if (el.parentNode) el.remove();
        messageStack = messageStack.filter(x => x !== el);
    }, 5000);
}


/* =========================================================
   RADAR UNION (wspólny zasięg niebieskich)
========================================================= */

let radarUnion = L.polygon([], {
    color: "#55ccff",
    weight: 2,
    opacity: 0.9,
    fillOpacity: 0,
    pane: "aircraftPane"
}).addTo(map);

function radarPoints(lat, lon, radiusKm, n = 36) {
    const pts = [];
    for (let i = 0; i < n; i++) {
        const ang = i * 360 / n;
        const p = moveLatLon(lat, lon, ang, radiusKm);
        pts.push([p.lat, p.lon]);
    }
    return pts;
}

function convexHull(points) {
    if (points.length < 3) return points;

    let pts = points.map(p => ({ x: p[1], y: p[0] }));
    pts.sort((a, b) => a.x === b.x ? a.y - b.y : a.x - b.x);

    const cross = (o, a, b) =>
        (a.x - o.x) * (b.y - o.y) -
        (a.y - o.y) * (b.x - o.x);

    let lower = [];
    for (let p of pts) {
        while (lower.length >= 2 &&
               cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0)
            lower.pop();
        lower.push(p);
    }

    let upper = [];
    for (let i = pts.length - 1; i >= 0; i--) {
        let p = pts[i];
        while (upper.length >= 2 &&
               cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0)
            upper.pop();
        upper.push(p);
    }

    let hull = lower.slice(0, -1).concat(upper.slice(0, -1));
    return hull.map(p => [p.y, p.x]);
}

function updateRadarUnion() {
    let cloud = [];

    for (let f of f16s)
        if (f.exists)
            cloud.push(...radarPoints(f.lat, f.lon, f.radarRange));

    if (awacs && awacs.exists)
        cloud.push(...radarPoints(awacs.lat, awacs.lon, UNITS.AWACS.radarRange));

    if (cloud.length < 3)
        return radarUnion.setLatLngs([]);

    radarUnion.setLatLngs(convexHull(cloud));
}


/* =========================================================
   INIT — UKŁAD SIŁ
========================================================= */

function init() {

    /* -----------------------------------------
       MiG-31 — RU (z Petersburga na Bałtyk)
    ----------------------------------------- */

    const wpRU = [
        { lat: 59.95, lon: 30.33 },
        { lat: 59.44, lon: 24.75 },
        { lat: 58.23, lon: 22.51 }
    ];

    const migRU1 = new Mig31("MIG31-RU-1", 59.95, 30.33, 240);
    migRU1.waypoints = wpRU;
    migRU1.currentWaypoint = 0;
    migRU1.targetPoint = wpRU[0];

    const migRU2 = new Mig31("MIG31-RU-2", 59.97, 30.40, 240);
    migRU2.waypoints = wpRU;
    migRU2.currentWaypoint = 0;
    migRU2.targetPoint = wpRU[0];

    // para RU
    migRU1.isWingman = false;
    migRU2.isWingman = true;
    migRU2.leader = migRU1;
    migRU2.formationDistKm = 3;
    migRU2.formationRelBearing = -60;

    mig31s.push(migRU1, migRU2);


    /* -----------------------------------------
       MiG-31 — BY (z Białorusi)
    ----------------------------------------- */

    const wpBY = [
        { lat: 54.50, lon: 26.50 },
        { lat: 55.80, lon: 23.00 },
        { lat: 56.40, lon: 20.80 }
    ];

    const migBY1 = new Mig31("MIG31-BY-1", 53.88, 27.54, 330);
    migBY1.waypoints = wpBY;
    migBY1.currentWaypoint = 0;
    migBY1.targetPoint = wpBY[0];

    const migBY2 = new Mig31("MIG31-BY-2", 53.90, 27.60, 330);
    migBY2.waypoints = wpBY;
    migBY2.currentWaypoint = 0;
    migBY2.targetPoint = wpBY[0];

    // para BY
    migBY1.isWingman = false;
    migBY2.isWingman = true;
    migBY2.leader = migBY1;
    migBY2.formationDistKm = 3;
    migBY2.formationRelBearing = -60;

    mig31s.push(migBY1, migBY2);


    /* -----------------------------------------
       F-16 — dyżury: Powidz, Łask, Warszawa
    ----------------------------------------- */

    // Powidz
    const fPO1 = new F16("F16-PO-1", 52.37, 17.84, 0);
    const fPO2 = new F16("F16-PO-2", 52.38, 17.90, 0);

    fPO1.isWingman = false;
    fPO2.isWingman = true;
    fPO2.leader = fPO1;
    fPO2.formationDistKm = 2;
    fPO2.formationRelBearing = -60;

    // Łask
    const fLA1 = new F16("F16-LA-1", 51.55, 19.18, 270);
    const fLA2 = new F16("F16-LA-2", 51.57, 19.21, 270);

    fLA1.isWingman = false;
    fLA2.isWingman = true;
    fLA2.leader = fLA1;
    fLA2.formationDistKm = 2;
    fLA2.formationRelBearing = -60;

    // Warszawa
    const fWA1 = new F16("F16-WA-1", 52.27, 21.00, 300);
    const fWA2 = new F16("F16-WA-2", 52.29, 21.05, 300);

    fWA1.isWingman = false;
    fWA2.isWingman = true;
    fWA2.leader = fWA1;
    fWA2.formationDistKm = 2;
    fWA2.formationRelBearing = -60;

    f16s.push(fPO1, fPO2, fLA1, fLA2, fWA1, fWA2);


    /* -----------------------------------------
       SU-24 — start nad Gotlandią → Kaliningrad / Bornholm
    ----------------------------------------- */

    const GOT_A = { lat: 57.50, lon: 18.50 };  // para A
    const GOT_B = { lat: 57.45, lon: 18.60 };  // para B

    const KAL_1 = { lat: 54.89, lon: 20.59 };
    const KAL_2 = { lat: 54.83, lon: 20.35 };

    const BOR_1 = { lat: 55.18, lon: 14.91 };
    const BOR_2 = { lat: 55.10, lon: 15.05 };

    // PARA A: Gotland → Kaliningrad
    const suA1 = new Su24("SU24-A1", GOT_A.lat, GOT_A.lon, 140);
    suA1.orbitMode = "CIRCLE";
    suA1.orbitCenter = KAL_1;
    suA1.orbitRadiusKm = 35;
    suA1.reachOrbitTarget = KAL_1;

    const suA2 = new Su24("SU24-A2", GOT_A.lat + 0.05, GOT_A.lon + 0.08, 140);
    suA2.orbitMode = "CIRCLE";
    suA2.orbitCenter = KAL_2;
    suA2.orbitRadiusKm = 30;
    suA2.reachOrbitTarget = KAL_2;

    suA1.isWingman = false;
    suA2.isWingman = true;
    suA2.leader = suA1;
    suA2.formationDistKm = 3;
    suA2.formationRelBearing = -60;

    su24s.push(suA1, suA2);

    // PARA B: Gotland → Bornholm
    const suB1 = new Su24("SU24-B1", GOT_B.lat, GOT_B.lon, 220);
    suB1.orbitMode = "CIRCLE";
    suB1.orbitCenter = BOR_1;
    suB1.orbitRadiusKm = 28;
    suB1.reachOrbitTarget = BOR_1;

    const suB2 = new Su24("SU24-B2", GOT_B.lat - 0.03, GOT_B.lon + 0.05, 220);
    suB2.orbitMode = "CIRCLE";
    suB2.orbitCenter = BOR_2;
    suB2.orbitRadiusKm = 24;
    suB2.reachOrbitTarget = BOR_2;

    suB1.isWingman = false;
    suB2.isWingman = true;
    suB2.leader = suB1;
    suB2.formationDistKm = 3;
    suB2.formationRelBearing = -60;

    su24s.push(suB1, suB2);


    /* -----------------------------------------
       AWACS
    ----------------------------------------- */

    awacs = new AWACS("AWACS-SAAB", 53.43, 14.55, 0);

    f16s.forEach(f => {
        f.setTrackVisible(true);
        f.setRadarVisible(false);
    });
    if (awacs) {
        awacs.setTrackVisible(true);
        awacs.setRadarVisible(false);
    }

    setActive(f16s[0]);
    updateRadarUnion();
}


/* =========================================================
   HUD / SELEKCJA
========================================================= */

function hideAll() {
    [...f16s, ...su24s, ...mig31s, awacs]
        .forEach(o => {
            if (!o || !o.exists) return;
            o.setRadarVisible && o.setRadarVisible(false);
            o.setWeaponVisible && o.setWeaponVisible(false);
            o.setTrackVisible && o.setTrackVisible(false);
        });

    f16s.forEach(f => f.setTrackVisible(true));
    if (awacs) awacs.setTrackVisible(true);
}

function setActive(obj) {
    if (!obj || !obj.exists) return;
    active = obj;

    hideAll();

    obj.setWeaponVisible && obj.setWeaponVisible(true);
    obj.setTrackVisible && obj.setTrackVisible(true);

    updateHud();
    updateFireButton();
}

function updateHud() {
    if (!active || !active.exists) {
        document.getElementById("hud-callsign").innerHTML = "CALLSIGN: ---";
        document.getElementById("hud-alt").innerHTML = "ALT: ---";
        document.getElementById("hud-speed").innerHTML = "SPD: ---";
        document.getElementById("hud-fuel").innerHTML = "FUEL: ---";
        document.getElementById("hud-weapons").innerHTML = "ARM: ---";
        document.getElementById("hud-mgrs").innerHTML = "MGRS: ---";
        return;
    }

    document.getElementById("hud-callsign").innerHTML = "CALLSIGN: " + active.name;
    document.getElementById("hud-alt").innerHTML = "ALT: " + (active.alt * 3.281).toFixed(0) + " ft";
    document.getElementById("hud-speed").innerHTML = "SPD: " + active.speed.toFixed(0) + " kt";
    document.getElementById("hud-fuel").innerHTML = "FUEL: " + Math.max(0, active.fuel / active.fuelMax * 100).toFixed(0) + "%";
    document.getElementById("hud-mgrs").innerHTML = "MGRS: " + safeToMGRS(active.lat, active.lon);

    if (active.type === "f16")
        document.getElementById("hud-weapons").innerHTML = "ARM: AIM-120 x" + active.amraamCount;
    else if (active.type === "su24")
        document.getElementById("hud-weapons").innerHTML = "ARM: AG x" + active.rocketsLeft;
    else if (active.type === "mig31")
        document.getElementById("hud-weapons").innerHTML = "ARM: R-37M x" + active.r37mCount;
    else
        document.getElementById("hud-weapons").innerHTML = "ARM: ---";
}


/* =========================================================
   MAP CLICK
========================================================= */

map.on("click", e => {
    if (!active || !active.exists) return;

    if (active.type === "f16") {
        active.targetPoint = { lat: e.latlng.lat, lon: e.latlng.lng };
    } else if (active.type === "awacs") {
        awacs.setTransitTarget(e.latlng.lat, e.latlng.lng);
    }
});


/* =========================================================
   UI
========================================================= */

document.getElementById("engine").oninput = e => {
    if (active && active.type === "f16")
        active.enginePower = Number(e.target.value);
};

document.getElementById("timeFactor").innerHTML += `
    <option value="60">60×</option>
`;

document.getElementById("timeFactor").onchange = e => {
    timeFactor = Number(e.target.value);
    document.getElementById("hud-timefactor").innerHTML = `(×${timeFactor})`;
};

document.getElementById("fireBtn").onclick = fireWeapon;


/* =========================================================
   FIRE – F-16
========================================================= */

function findNearestEnemy(f16) {
    let t = null, best = 99999;

    for (const su of su24s) {
        if (!su.exists) continue;
        const d = distanceKm(f16.lat, f16.lon, su.lat, su.lon);
        if (d < best) { best = d; t = su; }
    }

    for (const m of mig31s) {
        if (!m.exists) continue;
        const d = distanceKm(f16.lat, f16.lon, m.lat, m.lon);
        if (d < best) { best = d; t = m; }
    }

    if (!t) return null;
    if (best > f16.amraamRange) return null;
    if (f16.amraamCooldown > 0) return null;

    return t;
}

function updateFireButton() {
    const btn = document.getElementById("fireBtn");

    if (!active || active.type !== "f16" || !active.exists)
        return btn.disabled = true;

    if (active.amraamCount <= 0)
        return btn.disabled = true;

    btn.disabled = !findNearestEnemy(active);
}

function fireWeapon() {
    if (!active || active.type !== "f16") return;

    const t = findNearestEnemy(active);
    if (!t) return;

    rockets.push(new Rocket(
        active.lat, active.lon,
        t,
        active.amraamSpeed,
        active.amraamRange,
        true
    ));

    active.amraamCount--;
    active.amraamCooldown = 10;

    pushMessage(`${active.name} → Fox-3 on ${t.name}`, "#00bfff");

    updateFireButton();
    updateHud();
}


/* =========================================================
   PLANNED ROUTE
========================================================= */

function updatePlannedRoute() {
    if (!active || !active.exists || active.type !== "f16" || !active.targetPoint)
        return plannedLine.setLatLngs([]);

    plannedLine.setLatLngs([
        [active.lat, active.lon],
        [active.targetPoint.lat, active.targetPoint.lon]
    ]);
}


/* =========================================================
   MAIN LOOP
========================================================= */

function loop() {
    const now = performance.now();
    let dt = (now - last) / 1000;
    last = now;

    if (dt <= 0 || dt > 5) dt = 0.016;

    missionTime += dt * timeFactor;

    const detected = new Set();


    /* ---------------- BLUE RADARS ---------------- */

    for (const f16 of f16s) {
        if (!f16.exists) continue;

        for (const su of su24s)
            if (su.exists &&
                distanceKm(f16.lat, f16.lon, su.lat, su.lon) < f16.radarRange)
                detected.add(su);

        for (const m31 of mig31s)
            if (m31.exists &&
                distanceKm(f16.lat, f16.lon, m31.lat, m31.lon) < f16.radarRange)
                detected.add(m31);
    }

    if (awacs && awacs.exists) {
        for (const su of su24s)
            if (su.exists &&
                distanceKm(awacs.lat, awacs.lon, su.lat, su.lon) < UNITS.AWACS.radarRange)
                detected.add(su);

        for (const m31 of mig31s)
            if (m31.exists &&
                distanceKm(awacs.lat, awacs.lon, m31.lat, m31.lon) < UNITS.AWACS.radarRange)
                detected.add(m31);
    }


    /* ---------------- RED STEALTH ---------------- */

    for (const su of su24s) {
        const ic = su.marker?._icon;
        if (ic) ic.style.display = detected.has(su) ? "block" : "none";

        su.track = [];
        su.path.setLatLngs([]);
        su.setTrackVisible(false);
    }

    for (const m31 of mig31s) {
        const ic = m31.marker?._icon;
        if (ic) ic.style.display = detected.has(m31) ? "block" : "none";

        m31.track = [];
        m31.path.setLatLngs([]);
        m31.setTrackVisible(false);
    }


    /* ---------------- BLUE ALWAYS VISIBLE -------- */

    for (const f of f16s) {
        if (!f.exists) continue;
        const ic = f.marker?._icon;
        if (ic) ic.style.display = "block";
    }

    if (awacs && awacs.exists) {
        const ic = awacs.marker?._icon;
        if (ic) ic.style.display = "block";
    }


    /* ---------------- UPDATE OBIEKTÓW ------------ */

    su24s.forEach(o => o.update(dt * timeFactor));
    mig31s.forEach(o => o.update(dt * timeFactor));
    f16s.forEach(o => o.update(dt * timeFactor));
    if (awacs) awacs.update(dt * timeFactor);
    rockets.forEach(o => o.update(dt * timeFactor));

    updateRadarUnion();
    updateHud();
    updateFireButton();
    updatePlannedRoute();

    requestAnimationFrame(loop);
}


/* =========================================================
   START
========================================================= */

init();
loop();
