/* =========================================================
   CLASSES.JS — jednostki + rakiety + AI
========================================================= */

/* Limit rakiet czerwonych na pojedynczy cel */
let redRocketTargetCount = new Map();

/* =========================================================
   F-16 — manualny + formacja
========================================================= */

class F16 {
    constructor(name, lat, lon, course) {
        const cfg = UNITS.F16C_PL;

        this.type = "f16";
        this.name = name;

        this.lat = lat;
        this.lon = lon;
        this.course = course;
        this.targetCourse = course;

        this.alt = 8000;
        this.speed = cfg.cruiseSpeed;
        this.maxSpeed = cfg.maxSpeed;
        this.minSpeed = cfg.minSpeed;
        this.accel = cfg.acceleration;
        this.turnRate = cfg.turnRate;

        this.enginePower = 5;

        this.fuelMax = cfg.fuelTotal;
        this.fuel = cfg.fuelTotal;
        this.fuelBurn = cfg.fuelBurn;

        this.radarRange = cfg.radarRange;

        this.amraamCount = cfg.weapons.amraam.count;
        this.amraamSpeed = cfg.weapons.amraam.speed;
        this.amraamRange = cfg.weapons.amraam.maxRange;
        this.amraamCooldown = 0;

        this.exists = true;
        this.targetPoint = null;
        this.track = [];

        // formacja (para)
        this.isWingman = false;
        this.leader = null;
        this.formationDistKm = 2;
        this.formationRelBearing = -60;

        this.marker = this._mkIcon();

        this.path = L.polyline([], {
            color: "#66aaff",
            weight: 1,
            opacity: 1,
            pane: "aircraftPane"
        }).addTo(map);

        this.radarCircle = L.circle([lat, lon], {
            radius: this.radarRange * 1000,
            color: "#66ccff",
            dashArray: "3 6",
            weight: 1,
            opacity: 0,
            fill: false,
            pane: "aircraftPane"
        }).addTo(map);

        this.weaponCircle = L.circle([lat, lon], {
            radius: this.amraamRange * 1000,
            color: "#cccccc",
            dashArray: "3 6",
            weight: 1,
            opacity: 0,
            fill: false,
            pane: "aircraftPane"
        }).addTo(map);
    }

    _mkIcon() {
        const icon = L.divIcon({
            html: `<img src="icons/f16.svg" style="width:24px;height:24px;transform:rotate(${this.course}deg)">`,
            iconSize: [24, 24],
            iconAnchor: [12, 12]
        });

        const m = L.marker([this.lat, this.lon], {
            icon,
            pane: "aircraftPane"
        }).addTo(map);

        m.on("click", () => setActive(this));
        return m;
    }

    setTrackVisible(v) { this.path.setStyle({ opacity: v ? 1 : 0.3 }); }
    setRadarVisible(v) { this.radarCircle.setStyle({ opacity: v ? 0.7 : 0.25 }); }
    setWeaponVisible(v) { this.weaponCircle.setStyle({ opacity: v ? 0.7 : 0 }); }

    update(dt) {
        if (!this.exists) return;

        // FORMATION FOLLOW (wingman)
        if (this.isWingman && this.leader && this.leader.exists) {
            const bearing = (this.leader.course + this.formationRelBearing + 360) % 360;
            const pos = moveLatLon(this.leader.lat, this.leader.lon, bearing, this.formationDistKm);

            this.lat = pos.lat;
            this.lon = pos.lon;
            this.course = this.leader.course;
            this.targetCourse = this.leader.course;

            this.marker.setLatLng([this.lat, this.lon]);
            const icF = this.marker._icon?.querySelector("img");
            if (icF) icF.style.transform = `rotate(${this.course}deg)`;

            this.radarCircle.setLatLng([this.lat, this.lon]);
            this.weaponCircle.setLatLng([this.lat, this.lon]);

            this.track.push([this.lat, this.lon]);
            this.path.setLatLngs(this.track);

            return;
        }

        this.fuel -= dt * this.fuelBurn;
        if (this.fuel <= 0) return this.destroy();

        this.amraamCooldown = Math.max(0, this.amraamCooldown - dt);

        // orbitowanie w IDLE – brak celu → lekkie zawracanie
        if (!this.targetPoint) {
            this.targetCourse = (this.targetCourse + this.turnRate * dt) % 360;
        } else {
            const dx = this.targetPoint.lon - this.lon;
            const dy = this.targetPoint.lat - this.lat;
            this.targetCourse = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
        }

        let diff = (this.targetCourse - this.course + 540) % 360 - 180;
        const maxTurn = this.turnRate * dt;
        if (Math.abs(diff) > maxTurn)
            this.course += maxTurn * Math.sign(diff);
        else
            this.course = this.targetCourse;

        this.speed += (this.enginePower / 10 * this.maxSpeed - this.speed) * this.accel;
        if (this.speed < this.minSpeed) this.speed = this.minSpeed;

        const distKm = this.speed * (dt / 3600) * 1.852;
        const pos = moveLatLon(this.lat, this.lon, this.course, distKm);

        this.lat = pos.lat;
        this.lon = pos.lon;

        this.track.push([this.lat, this.lon]);
        this.path.setLatLngs(this.track);

        this.marker.setLatLng([this.lat, this.lon]);
        const ic = this.marker._icon?.querySelector("img");
        if (ic) ic.style.transform = `rotate(${this.course}deg)`;

        this.radarCircle.setLatLng([this.lat, this.lon]);
        this.weaponCircle.setLatLng([this.lat, this.lon]);
    }

    destroy() {
        if (!this.exists) return;
        this.exists = false;

        pushMessage(`${this.name} destroyed`, "#ff5555");

        map.removeLayer(this.marker);
        map.removeLayer(this.path);
        map.removeLayer(this.radarCircle);
        map.removeLayer(this.weaponCircle);
    }
}

/* =========================================================
   Su-24 — AI + orbit + hunt AWACS/F-16 + formacja
========================================================= */

class Su24 {
    constructor(name, lat, lon, course) {
        const cfg = UNITS.SU24M;

        this.type = "su24";
        this.name = name;

        this.lat = lat;
        this.lon = lon;
        this.course = course;
        this.targetCourse = course;

        this.alt = 9000;
        this.speed = cfg.cruiseSpeed;
        this.cruiseSpeed = cfg.cruiseSpeed;
        this.maxSpeed = cfg.maxSpeed;
        this.minSpeed = cfg.minSpeed;
        this.accel = cfg.acceleration;
        this.turnRate = cfg.turnRate;

        this.fuelMax = cfg.fuelTotal;
        this.fuel = cfg.fuelTotal;
        this.fuelBurn = cfg.fuelBurn;

        this.radarRange = cfg.radarRange;

        this.rocketSpeed = cfg.weapons.rockets.speed;
        this.rocketRange = cfg.weapons.rockets.maxRange;
        this.rocketsLeft = cfg.weapons.rockets.count;
        this.fireCooldown = 0;

        this.exists = true;

        this.base = { lat: 54.89, lon: 20.59 };
        this.gotland = { lat: 57.5, lon: 18.5 };

        this.rtb = false;
        this.huntAwacs = false;

        // logika orbit
        this.orbitMode = "NONE";            // "NONE" | "CIRCLE"
        this.orbitCenter = { lat, lon };
        this.orbitRadiusKm = 30;
        this.orbitAngle = 0;
        this.orbitSpeedDeg = 1.2;          // spokojna orbita
        this.reachOrbitTarget = null;      // punkt do którego leci, zanim wejdzie w orbitę

        this.track = [];

        // formacja
        this.isWingman = false;
        this.leader = null;
        this.formationDistKm = 3;
        this.formationRelBearing = -60;

        this.marker = this._mkIcon();

        this.path = L.polyline([], {
            color: "red",
            weight: 1,
            pane: "aircraftPane"
        }).addTo(map);

        this.radarCircle = L.circle([lat, lon], {
            radius: this.radarRange * 1000,
            color: "#ff5555",
            dashArray: "3 6",
            weight: 1,
            opacity: 0,
            fill: false,
            pane: "aircraftPane"
        }).addTo(map);

        this.weaponCircle = L.circle([lat, lon], {
            radius: this.rocketRange * 1000,
            color: "#cccccc",
            dashArray: "3 6",
            weight: 1,
            opacity: 0,
            fill: false,
            pane: "aircraftPane"
        }).addTo(map);
    }

    _mkIcon() {
        const icon = L.divIcon({
            html: `<img src="icons/su24.svg" style="width:24px;height:24px;transform:rotate(${this.course}deg)">`,
            iconSize: [24, 24],
            iconAnchor: [12, 12]
        });

        const m = L.marker([this.lat, this.lon], { icon, pane: "aircraftPane" }).addTo(map);
        m.on("click", () => setActive(this));
        return m;
    }

    setTrackVisible(v) { this.path.setStyle({ opacity: v ? 1 : 0.3 }); }
    setRadarVisible(v) { this.radarCircle.setStyle({ opacity: v ? 0.5 : 0 }); }
    setWeaponVisible(v) { this.weaponCircle.setStyle({ opacity: v ? 0.5 : 0 }); }

    _updateOrbitGeometry(dt) {
        if (this.orbitMode !== "CIRCLE") return false;

        this.orbitAngle = (this.orbitAngle + this.orbitSpeedDeg * dt) % 360;
        const p = moveLatLon(this.orbitCenter.lat, this.orbitCenter.lon, this.orbitAngle, this.orbitRadiusKm);

        this.lat = p.lat;
        this.lon = p.lon;
        this.course = (this.orbitAngle + 90) % 360;
        this.targetCourse = this.course;

        this.track.push([this.lat, this.lon]);
        this.path.setLatLngs(this.track);

        this.marker.setLatLng([this.lat, this.lon]);
        const ic = this.marker._icon?.querySelector("img");
        if (ic) ic.style.transform = `rotate(${this.course}deg)`;

        this.radarCircle.setLatLng([this.lat, this.lon]);
        this.weaponCircle.setLatLng([this.lat, this.lon]);

        return true;
    }

    update(dt) {
        if (!this.exists) return;

        // formacja: wingman
        if (this.isWingman && this.leader && this.leader.exists) {
            const bearing = (this.leader.course + this.formationRelBearing + 360) % 360;
            const pos = moveLatLon(this.leader.lat, this.leader.lon, bearing, this.formationDistKm);

            this.lat = pos.lat;
            this.lon = pos.lon;
            this.course = this.leader.course;
            this.targetCourse = this.leader.course;

            this.marker.setLatLng([this.lat, this.lon]);
            const icF = this.marker._icon?.querySelector("img");
            if (icF) icF.style.transform = `rotate(${this.course}deg)`;

            this.radarCircle.setLatLng([this.lat, this.lon]);
            this.weaponCircle.setLatLng([this.lat, this.lon]);

            this.track.push([this.lat, this.lon]);
            this.path.setLatLngs(this.track);

            return;
        }

        this.fuel -= dt * this.fuelBurn;
        if (this.fuel <= 0) return this.destroy();

        if (this.rocketsLeft <= 0) this.rtb = true;

        this.fireCooldown = Math.max(0, this.fireCooldown - dt);

        // --- najbliższy F-16 ---
        let nearestF = null;
        let bestF = 99999;
        for (const f of f16s) {
            if (!f.exists) continue;
            const d = distanceKm(this.lat, this.lon, f.lat, f.lon);
            if (d < bestF) { bestF = d; nearestF = f; }
        }

        const aw = (awacs && awacs.exists) ? awacs : null;
        const dAw = aw ? distanceKm(this.lat, this.lon, aw.lat, aw.lon) : 99999;

        const tooCloseEvade = nearestF && bestF < 15;            // <15 km → ucieczka
        const canEngageF16 = nearestF && bestF < this.rocketRange;
        const detectAwacs  = aw && dAw < this.radarRange;

        let useOrbit = false;

        // 1) RTB
        if (this.rtb) {
            const dx = this.base.lon - this.lon;
            const dy = this.base.lat - this.lat;
            this.targetCourse = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
        }

        // 2) Krytyczna ucieczka, gdy F-16 za blisko
        else if (tooCloseEvade) {
            const dx = this.lon - nearestF.lon;
            const dy = this.lat - nearestF.lat;
            this.targetCourse = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
        }

        // 3) Atak AWACS – priorytet
        else if (detectAwacs) {
            this.huntAwacs = true;
            const dx = aw.lon - this.lon;
            const dy = aw.lat - this.lat;
            this.targetCourse = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
            this._autoFire(aw);
        }

        // 4) Atak F-16, jeżeli w zasięgu rakiet
        else if (canEngageF16) {
            this.huntAwacs = false;
            const dx = nearestF.lon - this.lon;
            const dy = nearestF.lat - this.lat;
            this.targetCourse = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
            this._autoFire(nearestF);
        }

        // 5) Lecimy do punktu orbity (np. Kaliningrad/Bornholm)
        else if (this.reachOrbitTarget) {
            const dx = this.reachOrbitTarget.lon - this.lon;
            const dy = this.reachOrbitTarget.lat - this.lat;
            this.targetCourse = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;

            const d = distanceKm(this.lat, this.lon, this.reachOrbitTarget.lat, this.reachOrbitTarget.lon);
            if (d < 8) this.reachOrbitTarget = null;
        }

        // 6) Orbitowanie nad celem
        else if (this.orbitMode === "CIRCLE") {
            useOrbit = true;
        }

        // 7) Stary patrol – Gotland
        else {
            const dGot = distanceKm(this.lat, this.lon, this.gotland.lat, this.gotland.lon);
            if (dGot > 40) {
                const dx = this.gotland.lon - this.lon;
                const dy = this.gotland.lat - this.lat;
                this.targetCourse = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
            } else {
                this.targetCourse = (this.targetCourse + 12 * dt) % 360;
            }
        }

        // Orbitowanie geometryczne (bez normalnego flight model)
        if (useOrbit && !this.huntAwacs && !this.rtb && !tooCloseEvade && !this.reachOrbitTarget) {
            this._updateOrbitGeometry(dt);
            return;
        }

        // --- realne sterowanie prędkością SU-24 ---
        const targetV = this.cruiseSpeed;
        this.speed += (targetV - this.speed) * this.accel * 0.6;

        if (this.speed < this.minSpeed) this.speed = this.minSpeed;
        if (this.speed > this.maxSpeed * 0.65) this.speed = this.maxSpeed * 0.65;

        let diff = (this.targetCourse - this.course + 540) % 360 - 180;
        const maxTurn = this.turnRate * dt;
        if (Math.abs(diff) > maxTurn)
            this.course += maxTurn * Math.sign(diff);
        else
            this.course = this.targetCourse;

        const distKm = this.speed * (dt / 3600) * 1.852;
        const pos = moveLatLon(this.lat, this.lon, this.course, distKm);

        this.lat = pos.lat;
        this.lon = pos.lon;

        this.track.push([this.lat, this.lon]);
        this.path.setLatLngs(this.track);

        this.marker.setLatLng([this.lat, this.lon]);
        const ic = this.marker._icon?.querySelector("img");
        if (ic) ic.style.transform = `rotate(${this.course}deg)`;

        this.radarCircle.setLatLng([this.lat, this.lon]);
        this.weaponCircle.setLatLng([this.lat, this.lon]);
    }

    _autoFire(target) {
        if (!target || !target.exists) return;
        if (this.fireCooldown > 0) return;
        if (this.rocketsLeft <= 0) return;

        let count = redRocketTargetCount.get(target) || 0;
        if (count >= 2) return;

        const d = distanceKm(this.lat, this.lon, target.lat, target.lon);
        if (d > this.rocketRange) return;

        rockets.push(new Rocket(
            this.lat, this.lon,
            target,
            this.rocketSpeed,
            this.rocketRange,
            false
        ));

        this.rocketsLeft--;
        redRocketTargetCount.set(target, count + 1);
        this.fireCooldown = 10;
    }

    destroy() {
        if (!this.exists) return;
        this.exists = false;

        pushMessage(`${this.name} destroyed`, "#ff2222");

        map.removeLayer(this.marker);
        map.removeLayer(this.path);
        map.removeLayer(this.radarCircle);
        map.removeLayer(this.weaponCircle);
    }
}

/* =========================================================
   MiG-31BM — waypoints + intercept + formacja
========================================================= */

class Mig31 {
    constructor(name, lat, lon, course) {
        const cfg = UNITS.MIG31BM;

        this.type = "mig31";
        this.name = name;

        this.lat = lat;
        this.lon = lon;
        this.course = course;
        this.targetCourse = course;

        this.alt = 16000;
        this.speed = cfg.cruiseSpeed;
        this.maxSpeed = cfg.maxSpeed;
        this.minSpeed = cfg.minSpeed;
        this.accel = cfg.acceleration;
        this.turnRate = cfg.turnRate;

        this.fuelMax = cfg.fuelTotal;
        this.fuel = cfg.fuelTotal;
        this.fuelBurn = cfg.fuelBurn;

        this.radarRange = cfg.radarRange;

        this.r37mCount = cfg.weapons.r37m.count;
        this.r37mSpeed = cfg.weapons.r37m.speed;
        this.r37mRange = cfg.weapons.r37m.maxRange;
        this.fireCooldown = 0;

        this.exists = true;

        this.base = { lat: 59.95, lon: 30.33 };
        this.rtb = false;

        this.waypoints = [];
        this.currentWaypoint = 0;
        this.targetPoint = null;

        this.track = [];

        // formacja
        this.isWingman = false;
        this.leader = null;
        this.formationDistKm = 3;
        this.formationRelBearing = -60;

        this.marker = this._mkIcon();

        this.path = L.polyline([], {
            color: "#ffaa00",
            weight: 1,
            pane: "aircraftPane"
        }).addTo(map);

        this.radarCircle = L.circle([lat, lon], {
            radius: this.radarRange * 1000,
            color: "#ffaa00",
            dashArray: "3 6",
            weight: 1,
            opacity: 0,
            fill: false,
            pane: "aircraftPane"
        }).addTo(map);
    }

    _mkIcon() {
        const icon = L.divIcon({
            html: `<img src="icons/mig31.svg" style="width:28px;height:28px;transform:rotate(${this.course}deg)">`,
            iconSize: [28, 28],
            iconAnchor: [14, 14]
        });

        const m = L.marker([this.lat, this.lon], {
            icon,
            pane: "aircraftPane"
        }).addTo(map);

        m.on("click", () => setActive(this));
        return m;
    }

    setTrackVisible(v) { this.path.setStyle({ opacity: v ? 1 : 0.3 }); }
    setRadarVisible(v) { this.radarCircle.setStyle({ opacity: v ? 0.6 : 0 }); }
    setWeaponVisible(v) {}

    update(dt) {
        if (!this.exists) return;

        // formacja – wingman
        if (this.isWingman && this.leader && this.leader.exists) {
            const bearing = (this.leader.course + this.formationRelBearing + 360) % 360;
            const pos = moveLatLon(this.leader.lat, this.leader.lon, bearing, this.formationDistKm);

            this.lat = pos.lat;
            this.lon = pos.lon;
            this.course = this.leader.course;
            this.targetCourse = this.leader.course;

            this.marker.setLatLng([this.lat, this.lon]);
            const icF = this.marker._icon?.querySelector("img");
            if (icF) icF.style.transform = `rotate(${this.course}deg)`;

            this.radarCircle.setLatLng([this.lat, this.lon]);

            this.track.push([this.lat, this.lon]);
            this.path.setLatLngs(this.track);

            return;
        }

        this.fuel -= dt * this.fuelBurn;
        if (this.fuel <= 0) return this.destroy();

        if (this.r37mCount <= 0) this.rtb = true;

        this.fireCooldown = Math.max(0, this.fireCooldown - dt);

        const aw = (awacs && awacs.exists) ? awacs : null;
        const dAw = aw ? distanceKm(this.lat, this.lon, aw.lat, aw.lon) : 99999;

        let nearestF = null;
        let bestF = 99999;
        for (const f of f16s) {
            if (!f.exists) continue;
            const d = distanceKm(this.lat, this.lon, f.lat, f.lon);
            if (d < bestF) { bestF = d; nearestF = f; }
        }

        if (this.rtb) {
            const dx = this.base.lon - this.lon;
            const dy = this.base.lat - this.lat;
            this.targetCourse = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
        }

        else if (aw && dAw < this.r37mRange) {
            const dx = aw.lon - this.lon;
            const dy = aw.lat - this.lat;
            this.targetCourse = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
            this._autoFire(aw);
        }

        else if (nearestF && bestF < this.r37mRange) {
            const dx = nearestF.lon - this.lon;
            const dy = nearestF.lat - this.lat;
            this.targetCourse = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
            this._autoFire(nearestF);
        }

        else if (this.targetPoint) {
            const dx = this.targetPoint.lon - this.lon;
            const dy = this.targetPoint.lat - this.lat;
            this.targetCourse = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;

            const d = distanceKm(this.lat, this.lon, this.targetPoint.lat, this.targetPoint.lon);
            if (d < 8 && this.waypoints.length > 0) {
                this.currentWaypoint = (this.currentWaypoint + 1) % this.waypoints.length;
                this.targetPoint = this.waypoints[this.currentWaypoint];
            }
        }

        let diff = (this.targetCourse - this.course + 540) % 360 - 180;
        const maxTurn = this.turnRate * dt;
        if (Math.abs(diff) > maxTurn)
            this.course += maxTurn * Math.sign(diff);
        else
            this.course = this.targetCourse;

        this.speed += (this.maxSpeed - this.speed) * this.accel;
        if (this.speed < this.minSpeed) this.speed = this.minSpeed;

        const distKm = this.speed * (dt / 3600) * 1.852;
        const pos = moveLatLon(this.lat, this.lon, this.course, distKm);

        this.lat = pos.lat;
        this.lon = pos.lon;

        this.track.push([this.lat, this.lon]);
        this.path.setLatLngs(this.track);

        this.marker.setLatLng([this.lat, this.lon]);
        const ic = this.marker._icon?.querySelector("img");
        if (ic) ic.style.transform = `rotate(${this.course}deg)`;

        this.radarCircle.setLatLng([this.lat, this.lon]);
    }

    _autoFire(target) {
        if (!target || !target.exists) return;
        if (this.fireCooldown > 0) return;
        if (this.r37mCount <= 0) return;

        const d = distanceKm(this.lat, this.lon, target.lat, target.lon);
        if (d > this.r37mRange) return;

        let c = redRocketTargetCount.get(target) || 0;
        if (c >= 2) return;

        rockets.push(new Rocket(
            this.lat, this.lon,
            target,
            this.r37mSpeed,
            this.r37mRange,
            false
        ));

        this.r37mCount--;
        redRocketTargetCount.set(target, c + 1);
        this.fireCooldown = 10;
    }

    destroy() {
        if (!this.exists) return;
        this.exists = false;

        pushMessage(`${this.name} destroyed`, "#ffaa00");

        map.removeLayer(this.marker);
        map.removeLayer(this.path);
        map.removeLayer(this.radarCircle);
    }
}

/* =========================================================
   AWACS — transit + orbit
========================================================= */

class AWACS {
    constructor(name, lat, lon, course) {
        const cfg = UNITS.AWACS;

        this.type = "awacs";
        this.name = name;

        this.lat = lat;
        this.lon = lon;
        this.course = course;
        this.targetCourse = course;

        this.alt = 8000;

        this.speed = cfg.cruiseSpeed;
        this.maxSpeed = cfg.maxSpeed;
        this.minSpeed = cfg.minSpeed;
        this.accel = cfg.acceleration;

        this.turnRateTransit = cfg.turnRateTransit;
        this.turnRateOrbit = cfg.turnRateOrbit;

        this.radarRange = cfg.radarRange;

        this.exists = true;
        this.mode = "ORBIT";
        this.targetPoint = null;

        this.track = [];

        this.marker = this._mkIcon();

        this.path = L.polyline([], {
            color: "#66aaff",
            weight: 1,
            pane: "aircraftPane"
        }).addTo(map);

        this.radarCircle = L.circle([lat, lon], {
            radius: this.radarRange * 1000,
            color: "#66ccff",
            dashArray: "3 6",
            weight: 1,
            opacity: 0.7,
            pane: "aircraftPane",
            fill: false
        }).addTo(map);
    }

    _mkIcon() {
        const icon = L.divIcon({
            html: `<img src="icons/awacs.svg" style="width:28px;height:28px;transform:rotate(${this.course}deg)">`,
            iconSize: [28, 28],
            iconAnchor: [14, 14]
        });

        const m = L.marker([this.lat, this.lon], { icon, pane: "aircraftPane" }).addTo(map);
        m.on("click", () => setActive(this));
        return m;
    }

    setTrackVisible(v) { this.path.setStyle({ opacity: v ? 1 : 0.3 }); }
    setRadarVisible(v) { this.radarCircle.setStyle({ opacity: v ? 0.7 : 0 }); }
    setWeaponVisible(v) {}

    setTransitTarget(lat, lon) {
        this.targetPoint = { lat, lon };
        this.mode = "TRANSIT";
    }

    update(dt) {
        if (!this.exists) return;

        if (this.mode === "TRANSIT") this._updateTransit(dt);
        else this._updateOrbit(dt);

        this.marker.setLatLng([this.lat, this.lon]);
        const ic = this.marker._icon?.querySelector("img");
        if (ic) ic.style.transform = `rotate(${this.course}deg)`;

        this.radarCircle.setLatLng([this.lat, this.lon]);

        this.track.push([this.lat, this.lon]);
        this.path.setLatLngs(this.track);
    }

    _updateTransit(dt) {
        if (!this.targetPoint) {
            this.mode = "ORBIT";
            return;
        }

        const dx = this.targetPoint.lon - this.lon;
        const dy = this.targetPoint.lat - this.lat;
        const tgt = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;

        let diff = (tgt - this.course + 540) % 360 - 180;
        const maxTurn = this.turnRateTransit * dt;
        if (Math.abs(diff) > maxTurn)
            this.course += Math.sign(diff) * maxTurn;
        else
            this.course = tgt;

        this.speed += (this.maxSpeed - this.speed) * this.accel;
        if (this.speed < this.minSpeed) this.speed = this.minSpeed;

        const distKm = this.speed * (dt / 3600) * 1.852;
        const pos = moveLatLon(this.lat, this.lon, this.course, distKm);

        this.lat = pos.lat;
        this.lon = pos.lon;

        const d = distanceKm(this.lat, this.lon, this.targetPoint.lat, this.targetPoint.lon);
        if (d < 5) {
            this.mode = "ORBIT";
            this.targetPoint = null;
        }
    }

    _updateOrbit(dt) {
        this.speed += (this.maxSpeed - this.speed) * this.accel;
        if (this.speed < this.minSpeed) this.speed = this.minSpeed;

        this.course = (this.course + this.turnRateOrbit * dt) % 360;

        const distKm = this.speed * (dt / 3600) * 1.852;
        const pos = moveLatLon(this.lat, this.lon, this.course, distKm);

        this.lat = pos.lat;
        this.lon = pos.lon;
    }

    destroy() {
        if (!this.exists) return;
        this.exists = false;

        pushMessage(`${this.name} destroyed`, "#44ff88");

        map.removeLayer(this.marker);
        map.removeLayer(this.path);
        map.removeLayer(this.radarCircle);
    }
}

/* =========================================================
   RAKIETA
========================================================= */

class Rocket {
    constructor(lat, lon, target, speed, range, blueSide = true) {
        this.lat = lat;
        this.lon = lon;
        this.target = target;

        this.speed = speed;
        this.range = range;
        this.travelled = 0;

        this.blueSide = blueSide;
        this.exists = true;

        this.marker = L.circleMarker([lat, lon], {
            radius: 4,
            color: blueSide ? "cyan" : "orange",
            pane: "aircraftPane"
        }).addTo(map);
    }

    update(dt) {
        if (!this.exists) return;
        if (!this.target || !this.target.exists) return this.destroy();

        const d = distanceKm(this.lat, this.lon, this.target.lat, this.target.lon);
        if (d < 0.3) {
            this.target.destroy();
            this.destroy();
            return;
        }

        const br = Math.atan2(
            this.target.lon - this.lon,
            this.target.lat - this.lat
        );

        const distKm = this.speed * (dt / 3600) * 1.852;
        this.travelled += distKm;

        if (this.travelled > this.range) return this.destroy();

        const pos = moveLatLon(this.lat, this.lon, br * 180 / Math.PI, distKm);

        this.lat = pos.lat;
        this.lon = pos.lon;

        this.marker.setLatLng([this.lat, this.lon]);
    }

    destroy() {
        if (!this.exists) return;
        this.exists = false;

        if (!this.blueSide && this.target) {
            let c = redRocketTargetCount.get(this.target) || 0;
            redRocketTargetCount.set(this.target, Math.max(0, c - 1));
        }

        map.removeLayer(this.marker);
    }
}
