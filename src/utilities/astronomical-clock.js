
/*
 * Mehrdad Moshtaqi Website
 * Astronomical Clock
 * Version: 1.0.2
 *
 * Provides timezone-independent solar calculations.
 *
 * Responsibilities:
 * - Solar position.
 * - Sunrise and sunset.
 * - Solar noon.
 * - Civil twilight.
 * - Day/night determination.
 * - Polar day and polar night.
 *
 * No geolocation permission is requested.
 */

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const JULIAN_UNIX_EPOCH = 2440587.5;
const JULIAN_CENTURY_DAYS = 36525;
const DAY_MILLISECONDS = 86400000;

const SOLAR_ZENITH = 90.833;
const CIVIL_TWILIGHT_ZENITH = 96;

const isFiniteNumber = value =>
  typeof value === "number" && Number.isFinite(value);

const normalizeDegrees = value =>
  ((value % 360) + 360) % 360;

const normalizeMinutes = value =>
  ((value % 1440) + 1440) % 1440;

const degreesToRadians = value => value * DEG_TO_RAD;
const radiansToDegrees = value => value * RAD_TO_DEG;

const clamp = (value, min, max) =>
  Math.min(max, Math.max(min, value));

const validateCoordinates = (latitude, longitude) =>
  isFiniteNumber(latitude) &&
  isFiniteNumber(longitude) &&
  latitude >= -90 &&
  latitude <= 90 &&
  longitude >= -180 &&
  longitude <= 180;

const normalizeDate = value => {
  const date = value instanceof Date
    ? new Date(value.getTime())
    : new Date(value);

  return Number.isFinite(date.getTime())
    ? date
    : null;
};

const getUTCMidnight = date =>
  new Date(Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate()
  ));

const toJulianDay = date =>
  date.getTime() / DAY_MILLISECONDS +
  JULIAN_UNIX_EPOCH;

const fromJulianDay = value =>
  new Date(
    (value - JULIAN_UNIX_EPOCH) *
    DAY_MILLISECONDS
  );

const toJulianCentury = value =>
  (value - 2451545) / JULIAN_CENTURY_DAYS;

const getMeanLongitude = century =>
  normalizeDegrees(
    280.46646 +
    century * (
      36000.76983 +
      century * 0.0003032
    )
  );

const getMeanAnomaly = century =>
  357.52911 +
  century * (
    35999.05029 -
    0.0001537 * century
  );

const getOrbitEccentricity = century =>
  0.016708634 -
  century * (
    0.000042037 +
    0.0000001267 * century
  );

const getEquationOfCenter = (century, anomaly) => {
  const radians = degreesToRadians(anomaly);

  return (
    Math.sin(radians) * (
      1.914602 -
      century * (
        0.004817 +
        0.000014 * century
      )
    ) +
    Math.sin(2 * radians) * (
      0.019993 -
      0.000101 * century
    ) +
    Math.sin(3 * radians) * 0.000289
  );
};

const getTrueLongitude = century =>
  getMeanLongitude(century) +
  getEquationOfCenter(
    century,
    getMeanAnomaly(century)
  );

const getApparentLongitude = century => {
  const omega = 125.04 - 1934.136 * century;

  return (
    getTrueLongitude(century) -
    0.00569 -
    0.00478 * Math.sin(
      degreesToRadians(omega)
    )
  );
};

const getMeanObliquity = century => {
  const seconds =
    21.448 -
    century * (
      46.8150 +
      century * (
        0.00059 -
        century * 0.001813
      )
    );

  return 23 + (26 + seconds / 60) / 60;
};

const getCorrectedObliquity = century => {
  const omega = 125.04 - 1934.136 * century;

  return (
    getMeanObliquity(century) +
    0.00256 * Math.cos(
      degreesToRadians(omega)
    )
  );
};

const getSolarDeclination = century => {
  const obliquity = degreesToRadians(
    getCorrectedObliquity(century)
  );

  const longitude = degreesToRadians(
    getApparentLongitude(century)
  );

  return Math.asin(
    Math.sin(obliquity) * Math.sin(longitude)
  );
};

const getEquationOfTime = century => {
  const obliquity = degreesToRadians(
    getCorrectedObliquity(century)
  );

  const longitude = degreesToRadians(
    getMeanLongitude(century)
  );

  const eccentricity = getOrbitEccentricity(century);

  const anomaly = degreesToRadians(
    getMeanAnomaly(century)
  );

  const y = Math.tan(obliquity / 2) ** 2;

  const equation =
    y * Math.sin(2 * longitude) -
    2 * eccentricity * Math.sin(anomaly) +
    4 * eccentricity * y *
      Math.sin(anomaly) *
      Math.cos(2 * longitude) -
    0.5 * y ** 2 *
      Math.sin(4 * longitude) -
    1.25 * eccentricity ** 2 *
      Math.sin(2 * anomaly);

  return 4 * radiansToDegrees(equation);
};

const getSolarData = date => {
  const century = toJulianCentury(
    toJulianDay(date)
  );

  return {
    century,
    declination: getSolarDeclination(century),
    equationOfTime: getEquationOfTime(century)
  };
};

const getSolarHourAngle = (
  latitude,
  declination,
  zenith
) => {
  const latitudeRadians = degreesToRadians(latitude);
  const zenithRadians = degreesToRadians(zenith);

  const denominator =
    Math.cos(latitudeRadians) *
    Math.cos(declination);

  if (Math.abs(denominator) < 1e-12) {
    const numerator =
      Math.cos(zenithRadians) -
      Math.sin(latitudeRadians) *
      Math.sin(declination);

    return {
      status: numerator > 0
        ? "polar-night"
        : "polar-day",
      angle: null
    };
  }

  const cosine = (
    Math.cos(zenithRadians) -
    Math.sin(latitudeRadians) *
    Math.sin(declination)
  ) / denominator;

  if (cosine > 1) {
    return {
      status: "polar-night",
      angle: null
    };
  }

  if (cosine < -1) {
    return {
      status: "polar-day",
      angle: null
    };
  }

  return {
    status: "normal",
    angle: Math.acos(clamp(cosine, -1, 1))
  };
};

const getSolarNoonJulianDay = (date, longitude) => {
  const initialDay = toJulianDay(date);
  const initialCentury = toJulianCentury(initialDay);

  const initialEquation =
    getEquationOfTime(initialCentury);

  const approximateNoon =
    initialDay +
    (
      720 -
      4 * longitude -
      initialEquation
    ) / 1440;

  const refinedCentury =
    toJulianCentury(approximateNoon);

  const refinedEquation =
    getEquationOfTime(refinedCentury);

  return (
    initialDay +
    (
      720 -
      4 * longitude -
      refinedEquation
    ) / 1440
  );
};

const getSolarEvent = (
  date,
  latitude,
  longitude,
  zenith,
  isSunrise
) => {
  const utcMidnight = getUTCMidnight(date);

  const noonJulianDay =
    getSolarNoonJulianDay(
      utcMidnight,
      longitude
    );

  const noonDate = fromJulianDay(noonJulianDay);
  const solarData = getSolarData(noonDate);

  const hourAngle = getSolarHourAngle(
    latitude,
    solarData.declination,
    zenith
  );

  if (hourAngle.status !== "normal") {
    return {
      status: hourAngle.status,
      timestamp: null
    };
  }

  const angleDegrees =
    radiansToDegrees(hourAngle.angle);

  const offsetMinutes =
    angleDegrees * 4;

  const timestamp =
    noonDate.getTime() +
    (isSunrise ? -offsetMinutes : offsetMinutes) *
      60000;

  return {
    status: "normal",
    timestamp
  };
};

const getSolarPositionAtDate = (
  date,
  latitude,
  longitude
) => {
  const solarData = getSolarData(date);

  const utcMinutes =
    date.getUTCHours() * 60 +
    date.getUTCMinutes() +
    date.getUTCSeconds() / 60 +
    date.getUTCMilliseconds() / 60000;

  const trueSolarMinutes = normalizeMinutes(
    utcMinutes +
    solarData.equationOfTime +
    4 * longitude
  );

  const hourAngleDegrees =
    trueSolarMinutes / 4 - 180;

  const hourAngle = degreesToRadians(
    hourAngleDegrees
  );

  const latitudeRadians =
    degreesToRadians(latitude);

  const zenith = Math.acos(
    clamp(
      Math.sin(latitudeRadians) *
        Math.sin(solarData.declination) +
      Math.cos(latitudeRadians) *
        Math.cos(solarData.declination) *
        Math.cos(hourAngle),
      -1,
      1
    )
  );

  const elevation =
    90 - radiansToDegrees(zenith);

  const azimuth = normalizeDegrees(
    radiansToDegrees(
      Math.atan2(
        Math.sin(hourAngle),
        Math.cos(hourAngle) *
          Math.sin(latitudeRadians) -
          Math.tan(solarData.declination) *
          Math.cos(latitudeRadians)
      )
    ) + 180
  );

  return {
    elevation,
    azimuth,
    declination: radiansToDegrees(
      solarData.declination
    ),
    equationOfTime: solarData.equationOfTime,
    hourAngle: hourAngleDegrees
  };
};

const getDailySolarEvents = (
  date,
  latitude,
  longitude
) => {
  const sunrise = getSolarEvent(
    date,
    latitude,
    longitude,
    SOLAR_ZENITH,
    true
  );

  const sunset = getSolarEvent(
    date,
    latitude,
    longitude,
    SOLAR_ZENITH,
    false
  );

  const civilDawn = getSolarEvent(
    date,
    latitude,
    longitude,
    CIVIL_TWILIGHT_ZENITH,
    true
  );

  const civilDusk = getSolarEvent(
    date,
    latitude,
    longitude,
    CIVIL_TWILIGHT_ZENITH,
    false
  );

  const solarNoon = getSolarNoonJulianDay(
    getUTCMidnight(date),
    longitude
  );

  let status = "normal";

  if (
    sunrise.status === "polar-day" ||
    sunset.status === "polar-day"
  ) {
    status = "polar-day";
  } else if (
    sunrise.status === "polar-night" ||
    sunset.status === "polar-night"
  ) {
    status = "polar-night";
  }

  return {
    date: getUTCMidnight(date).toISOString(),
    sunrise: sunrise.timestamp,
    sunset: sunset.timestamp,
    civilDawn: civilDawn.timestamp,
    civilDusk: civilDusk.timestamp,
    solarNoon: fromJulianDay(solarNoon).getTime(),
    status
  };
};

const validateInput = (date, latitude, longitude) => (
  date !== null &&
  validateCoordinates(latitude, longitude)
);

export const getSolarPosition = (
  date = new Date(),
  latitude,
  longitude
) => {
  const normalizedDate = normalizeDate(date);

  if (!validateInput(normalizedDate, latitude, longitude)) {
    return null;
  }

  return getSolarPositionAtDate(
    normalizedDate,
    latitude,
    longitude
  );
};

export const getSunriseSunset = (
  date = new Date(),
  latitude,
  longitude
) => {
  const normalizedDate = normalizeDate(date);

  if (!validateInput(normalizedDate, latitude, longitude)) {
    return null;
  }

  return getDailySolarEvents(
    normalizedDate,
    latitude,
    longitude
  );
};

export const getSunrise = (
  date = new Date(),
  latitude,
  longitude
) => getSunriseSunset(
  date,
  latitude,
  longitude
)?.sunrise ?? null;

export const getSunset = (
  date = new Date(),
  latitude,
  longitude
) => getSunriseSunset(
  date,
  latitude,
  longitude
)?.sunset ?? null;

export const getSolarNoon = (
  date = new Date(),
  latitude,
  longitude
) => {
  const normalizedDate = normalizeDate(date);

  if (!validateInput(normalizedDate, latitude, longitude)) {
    return null;
  }

  return fromJulianDay(
    getSolarNoonJulianDay(
      getUTCMidnight(normalizedDate),
      longitude
    )
  ).getTime();
};

export const getCivilTwilight = (
  date = new Date(),
  latitude,
  longitude
) => {
  const normalizedDate = normalizeDate(date);

  if (!validateInput(normalizedDate, latitude, longitude)) {
    return null;
  }

  const dawn = getSolarEvent(
    normalizedDate,
    latitude,
    longitude,
    CIVIL_TWILIGHT_ZENITH,
    true
  );

  const dusk = getSolarEvent(
    normalizedDate,
    latitude,
    longitude,
    CIVIL_TWILIGHT_ZENITH,
    false
  );

  return {
    dawn: dawn.timestamp,
    dusk: dusk.timestamp,
    status: dawn.status === dusk.status
      ? dawn.status
      : "normal"
  };
};

export const getDayNight = (
  date = new Date(),
  latitude,
  longitude
) => {
  const normalizedDate = normalizeDate(date);

  if (!validateInput(normalizedDate, latitude, longitude)) {
    return "unknown";
  }

  const events = getDailySolarEvents(
    normalizedDate,
    latitude,
    longitude
  );

  if (events.status === "polar-day") return "day";
  if (events.status === "polar-night") return "night";

  if (
    events.sunrise === null ||
    events.sunset === null
  ) {
    return "unknown";
  }

  return (
    normalizedDate.getTime() >= events.sunrise &&
    normalizedDate.getTime() < events.sunset
  )
    ? "day"
    : "night";
};

export const getDaylightDuration = (
  date = new Date(),
  latitude,
  longitude
) => {
  const events = getSunriseSunset(
    date,
    latitude,
    longitude
  );

  if (
    !events ||
    events.sunrise === null ||
    events.sunset === null
  ) {
    return null;
  }

  return events.sunset - events.sunrise;
};

export const getSolarEventDate = timestamp => {
  if (!isFiniteNumber(timestamp)) return null;

  const date = new Date(timestamp);

  return Number.isFinite(date.getTime())
    ? date
    : null;
};

export const getSolarEventISO = timestamp => {
  const date = getSolarEventDate(timestamp);

  return date ? date.toISOString() : null;
};

export const isDay = (date, latitude, longitude) =>
  getDayNight(date, latitude, longitude) === "day";

export const isNight = (date, latitude, longitude) =>
  getDayNight(date, latitude, longitude) === "night";

export const getSolarDayPhase = (
  date = new Date(),
  latitude,
  longitude
) => {
  const normalizedDate = normalizeDate(date);

  if (!validateInput(normalizedDate, latitude, longitude)) {
    return "unknown";
  }

  const events = getDailySolarEvents(
    normalizedDate,
    latitude,
    longitude
  );

  if (events.status === "polar-day") return "polar-day";
  if (events.status === "polar-night") return "polar-night";

  if (
    events.civilDawn === null ||
    events.sunrise === null ||
    events.sunset === null ||
    events.civilDusk === null
  ) {
    return "unknown";
  }

  const timestamp = normalizedDate.getTime();

  if (
    timestamp < events.civilDawn ||
    timestamp >= events.civilDusk
  ) {
    return "night";
  }

  if (timestamp < events.sunrise) return "dawn";
  if (timestamp < events.sunset) return "day";

  return "dusk";
};

export const getSolarEventSummary = (
  date = new Date(),
  latitude,
  longitude
) => {
  const events = getSunriseSunset(
    date,
    latitude,
    longitude
  );

  if (!events) return null;

  return {
    ...events,
    daylightDuration:
      events.sunrise !== null &&
      events.sunset !== null
        ? events.sunset - events.sunrise
        : null
  };
};

export const validateSolarCoordinates = (
  latitude,
  longitude
) => validateCoordinates(latitude, longitude);

export default Object.freeze({
  getSolarPosition,
  getSunriseSunset,
  getSunrise,
  getSunset,
  getSolarNoon,
  getCivilTwilight,
  getDayNight,
  getDaylightDuration,
  getSolarEventDate,
  getSolarEventISO,
  isDay,
  isNight,
  getSolarDayPhase,
  getSolarEventSummary,
  validateSolarCoordinates
});
