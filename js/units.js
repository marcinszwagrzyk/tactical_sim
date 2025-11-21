/* =========================================================
   UNITS.JS — parametry techniczne wszystkich jednostek
========================================================= */

const UNITS = {

    /* ---------------- F-16C Block 52+ ---------------- */
    F16C_PL: {
        cruiseSpeed: 480,
        maxSpeed: 720,
        minSpeed: 250,
        acceleration: 0.02,
        turnRate: 8,

        /* fuelTotal: 3200,*/
        fuelTotal: 20_000,
        fuelBurn: 1.6,

        radarRange: 160,

        weapons: {
            amraam: {
                count: 6,
                speed: 2645,
                maxRange: 110
            }
        }
    },

    /* ---------------- Su-24M ---------------- */
    SU24M: {
        cruiseSpeed: 450,
        maxSpeed: 820,
        minSpeed: 260,
        acceleration: 0.015,
        turnRate: 5,

         /* fuelTotal: 3200,*/
        fuelTotal: 20_000,
        fuelBurn: 2.4,

        radarRange: 120,

        weapons: {
            rockets: {
                count: 4,
                speed: 1200,
                maxRange: 55
            }
        }
    },

    /* ---------------- AWACS (Saab Erieye) ---------------- */
    AWACS: {
        cruiseSpeed: 350,
        maxSpeed: 350,
        minSpeed: 250,
        acceleration: 0.02,

        turnRateTransit: 15,
        turnRateOrbit: 0.5,

        radarRange: 450
    },

    /* ---------------- MiG-31BM + R-37M ---------------- */
    MIG31BM: {
        cruiseSpeed: 750,
        maxSpeed: 1500,
        minSpeed: 450,
        acceleration: 0.03,
        turnRate: 10,

        fuelTotal: 40_000,
        fuelBurn: 4.8,

        radarRange: 300,

        weapons: {
            r37m: {
                count: 4,
                speed: 4100,
                maxRange: 150
            }
        }
    }
};
