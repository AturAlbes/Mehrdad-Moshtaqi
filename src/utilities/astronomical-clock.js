/*
 * Mehrdad Moshtaqi Website
 * Astronomical Clock
 * Version: 1.0.1
 *
 * Provides astronomical calculations for solar events.
 *
 * Features:
 * - Solar position calculation.
 * - Sunrise and sunset calculation.
 * - Solar noon calculation.
 * - Civil twilight calculation.
 * - Day/night determination.
 * - Polar day and polar night handling.
 * - Geographic coordinate validation.
 * - Timezone-independent UTC event timestamps.
 *
 * Notes:
 * - Calculations use the NOAA solar approximation.
 * - Results are estimates, not official astronomical observations.
 * - Geographic coordinates must be supplied by the caller.
 * - No geolocation permission is requested by this module.
 */

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

const JULIAN_UNIX_EPOCH = 2440587.5;
const JULIAN_CENTURY_DAYS = 36525;

const SOLAR_ZENITH = 90.833;
const CIVIL_TWILIGHT_ZENITH = 96;

const DAY_MILLISECONDS = 86400000;

const isFiniteNumber = (value) => {
  return (
    typeof value === "number" &&
    Number.isFinite(value)
  );
};

const normalizeDegrees = (value) => {
  return ((value % 360) + 360) % 360;
};

const normalizeRadians = (value) => {
  return ((value % (2 * Math.PI)) + 2 * Math.PI) %
    (2 * Math.PI);
};

const degreesToRadians = (degrees) => {
  return degrees * DEG_TO_RAD;
};

const radiansToDegrees = (radians) => {
  return radians * RAD_TO_DEG;
};

const clamp = (value, minimum, maximum) => {
  return Math.min(
    maximum,
    Math.max(minimum, value)
  );
};

const validateCoordinates = (latitude, longitude) => {
  return (
    isFiniteNumber(latitude) &&
    isFiniteNumber(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
};

const toJulianDay = (date) => {
  return (
    date.getTime() / DAY_MILLISECONDS +
    JULIAN_UNIX_EPOCH
  );
};

const fromJulianDay = (julianDay) => {
  return new Date(
    (julianDay - JULIAN_UNIX_EPOCH) *
    DAY_MILLISECONDS
  );
};

const toJulianCentury = (julianDay) => {
  return (
    julianDay - 2451545.0
  ) / JULIAN_CENTURY_DAYS;
};

const getGeometricMeanLongitude = (century) => {
  return normalizeDegrees(
    280.46646 +
    century * (
      36000.76983 +
      century * 0.0003032
    )
  );
};

const getGeometricMeanAnomaly = (century) => {
  return (
    357.52911 +
    century * (
      35999.05029 -
      0.0001537 * century
    )
  );
};

const getEarthOrbitEccentricity = (century) => {
  return (
    0.016708634 -
    century * (
      0.000042037 +
      0.0000001267 * century
    )
  );
};

const getSunEquationOfCenter = (
  century,
  meanAnomaly
) => {
  const anomaly = degreesToRadians(meanAnomaly);

  return (
    Math.sin(anomaly) * (
      1.914602 -
      century * (
        0.004817 +
        0.000014 * century
      )
    ) +
    Math.sin(2 * anomaly) * (
      0.019993 -
      0.000101 * century
    ) +
    Math.sin(3 * anomaly) * 0.000289
  );
};

const getSunTrueLongitude = (century) => {
  const meanLongitude =
    getGeometricMeanLongitude(century);

  const meanAnomaly =
    getGeometricMeanAnomaly(century);

  return (
    meanLongitude +
    getSunEquationOfCenter(
      century,
      meanAnomaly
    )
  );
};

const getSunApparentLongitude = (century) => {
  const trueLongitude =
    getSunTrueLongitude(century);

  const omega = 125.04 - 1934.136 * century;

  return (
    trueLongitude -
    0.00569 -
    0.00478 * Math.sin(
      degreesToRadians(omega)
    )
  );
};

const getMeanObliquity = (century) => {
  const seconds =
    21.448 -
    century * (
      46.8150 +
      century * (
        0.00059 -
        century * 0.001813
      )
    );

  return (
    23 +
    (26 + seconds / 60) / 60
  );
};

const getCorrectedObliquity = (century) => {
  const omega = 125.04 - 1934.136 * century;

  return (
    getMeanObliquity(century) +
    0.00256 * Math.cos(
      degreesToRadians(omega)
    )
  );
};

const getSolarDeclination = (century) => {
  const obliquity = degreesToRadians(
    getCorrectedObliquity(century)
  );

  const apparentLongitude = degreesToRadians(
    getSunApparentLongitude(century)
  );

  return Math.asin(
    Math.sin(obliquity) *
    Math.sin(apparentLongitude)
  );
};

const getEquationOfTime = (century) => {
  const obliquity = degreesToRadians(
    getCorrectedObliquity(century)
  );

  const meanLongitude = degreesToRadians(
    getGeometricMeanLongitude(century)
  );

  const eccentricity =
    getEarthOrbitEccentricity(century);

  const meanAnomaly = degreesToRadians(
    getGeometricMeanAnomaly(century)
  );

  const y = Math.tan(obliquity / 2) ** 2;

  const equation =
    y * Math.sin(2 * meanLongitude) -
    2 * eccentricity * Math.sin(meanAnomaly) +
    4 * eccentricity * y *
      Math.sin(meanAnomaly) *
      Math.cos(2 * meanLongitude) -
    0.5 * y ** 2 *
      Math.sin(4 * meanLongitude) -
    1.25 * eccentricity ** 2 *
      Math.sin(2 * meanAnomaly);

  return 4 * radiansToDegrees(equation);
};

const getSolarHourAngle = (
  latitude,
  declination,
  zenith
) => {
  const latitudeRadians =
    degreesToRadians(latitude);

  const zenithRadians =
    degreesToRadians(zenith);

  const cosine =
    (
      Math.cos(zenithRadians) -
      Math.sin(latitudeRadians) *
      Math.sin(declination)
    ) /
    (
      Math.cos(latitudeRadians) *
      Math.cos(declination)
    );

  if (cosine > 1) {
    return {
      status: "polar-night",
      angle: null,
    };
  }

  if (cosine < -1) {
    return {
      status: "polar-day",
      angle: null,
    };
  }

  return {
    status: "normal",
    angle: Math.acos(
      clamp(cosine, -1, 1)
    ),
  };
};

const getSolarNoonJulianDay = (
  date,
  longitude
) => {
  const initialJulianDay = toJulianDay(date);

  const initialCentury =
    toJulianCentury(initialJulianDay);

  const initialEquation =
    getEquationOfTime(initialCentury);

  const approximateNoon =
    initialJulianDay +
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
    initialJulianDay +
    (
      720 -
      4 * longitude -
      refinedEquation
    ) / 1440
  );
};

const getSolarEventJulianDay = (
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

  const century = toJulianCentury(
    noonJulianDay
  );

  const declination =
    getSolarDeclination(century);

  const hourAngle = getSolarHourAngle(
    latitude,
    declination,
    zenith
  );

  if (hourAngle.status !== "normal") {
    return {
      status: hourAngle.status,
      timestamp: null,
    };
  }

  const angleDegrees = radiansToDegrees(
    hourAngle.angle
  );

  const eventMinutes =
    isSunrise
      ? 720 -
        4 * longitude -
        angleDegrees * 4 -
        getEquationOfTime(century)
      : 720 -
        4 * longitude +
        angleDegrees * 4 -
        getEquationOfTime(century);

  const eventJulianDay =
    Math.floor(toJulianDay(utcMidnight) - 0.5) +
    0.5 +
    eventMinutes / 1440;

  return {
    status: "normal",
    timestamp: fromJulianDay(
      eventJulianDay
    ).getTime(),
  };
};

const getSolarPositionAtDate = (
  date,
  latitude,
  longitude
) => {
  const julianDay = toJulianDay(date);
  const century = toJulianCentury(julianDay);

  const declination =
    getSolarDeclination(century);

  const equationOfTime =
    getEquationOfTime(century);

  const utcMinutes =
    date.getUTCHours() * 60 +
    date.getUTCMinutes() +
    date.getUTCSeconds() / 60 +
    date.getUTCMilliseconds() / 60000;

  const trueSolarMinutes =
    (
      utcMinutes +
      equationOfTime +
      4 * longitude
    ) % 1440;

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
        Math.sin(declination) +
      Math.cos(latitudeRadians) *
        Math.cos(declination) *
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
          Math.tan(declination) *
          Math.cos(latitudeRadians)
      )
    ) + 180
  );

  return {
    elevation,
    azimuth,
    declination: radiansToDegrees(declination),
    equationOfTime,
    hourAngle: hourAngleDegrees,
  };
};

const getUTCMidnight = (date) => {
  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate()
    )
  );
};

const getDailySolarEvents = (
  date,
  latitude,
  longitude
) => {
  const sunrise = getSolarEventJulianDay(
    date,
    latitude,
    longitude,
    SOLAR_ZENITH,
    true
  );

  const sunset = getSolarEventJulianDay(
    date,
    latitude,
    longitude,
    SOLAR_ZENITH,
    false
  );

  const civilDawn = getSolarEventJulianDay(
    date,
    latitude,
    longitude,
    CIVIL_TWILIGHT_ZENITH,
    true
  );

  const civilDusk = getSolarEventJulianDay(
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

  const statuses = [
    sunrise.status,
    sunset.status,
  ];

  let dayNightStatus = "normal";

  if (
    statuses.includes("polar-day")
  ) {
    dayNightStatus = "polar-day";
  } else if (
    statuses.includes("polar-night")
  ) {
    dayNightStatus = "polar-night";
  }

  return {
    date: getUTCMidnight(date).toISOString(),
    sunrise: sunrise.timestamp,
    sunset: sunset.timestamp,
    civilDawn: civilDawn.timestamp,
    civilDusk: civilDusk.timestamp,
    solarNoon: fromJulianDay(solarNoon).getTime(),
    status: dayNightStatus,
  };
};

export const getSolarPosition = (
  date = new Date(),
  latitude,
  longitude
) => {
  const normalizedDate = date instanceof Date
    ? new Date(date.getTime())
    : new Date(date);

  if (
    Number.isNaN(normalizedDate.getTime()) ||
    !validateCoordinates(latitude, longitude)
  ) {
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
  const normalizedDate = date instanceof Date
    ? new Date(date.getTime())
    : new Date(date);

  if (
    Number.isNaN(normalizedDate.getTime()) ||
    !validateCoordinates(latitude, longitude)
  ) {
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
) => {
  const events = getSunriseSunset(
    date,
    latitude,
    longitude
  );

  return events?.sunrise ?? null;
};

export const getSunset = (
  date = new Date(),
  latitude,
  longitude
) => {
  const events = getSunriseSunset(
    date,
    latitude,
    longitude
  );

  return events?.sunset ?? null;
};

export const getSolarNoon = (
  date = new Date(),
  latitude,
  longitude
) => {
  const normalizedDate = date instanceof Date
    ? new Date(date.getTime())
    : new Date(date);

  if (
    Number.isNaN(normalizedDate.getTime()) ||
    !validateCoordinates(latitude, longitude)
  ) {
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
  const normalizedDate = date instanceof Date
    ? new Date(date.getTime())
    : new Date(date);

  if (
    Number.isNaN(normalizedDate.getTime()) ||
    !validateCoordinates(latitude, longitude)
  ) {
    return null;
  }

  const dawn = getSolarEventJulianDay(
    normalizedDate,
    latitude,
    longitude,
    CIVIL_TWILIGHT_ZENITH,
    true
  );

  const dusk = getSolarEventJulianDay(
    normalizedDate,
    latitude,
    longitude,
    CIVIL_TWILIGHT_ZENITH,
    false
  );

  return {
    dawn: dawn.timestamp,
    dusk: dusk.timestamp,
    status:
      dawn.status === dusk.status
        ? dawn.status
        : "normal",
  };
};

export const getDayNight = (
  date = new Date(),
  latitude,
  longitude
) => {
  const normalizedDate = date instanceof Date
    ? new Date(date.getTime())
    : new Date(date);

  if (
    Number.isNaN(normalizedDate.getTime()) ||
    !validateCoordinates(latitude, longitude)
  ) {
    return "unknown";
  }

  const events = getDailySolarEvents(
    normalizedDate,
    latitude,
    longitude
  );

  if (events.status === "polar-day") {
    return "day";
  }

  if (events.status === "polar-night") {
    return "night";
  }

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

export const getSolarEventDate = (timestamp) => {
  if (
    !isFiniteNumber(timestamp)
  ) {
    return null;
  }

  const date = new Date(timestamp);

  return Number.isNaN(date.getTime())
    ? null
    : date;
};

export const getSolarEventISO = (timestamp) => {
  const date = getSolarEventDate(timestamp);

  return date
    ? date.toISOString()
    : null;
};

export const isDay = (
  date,
  latitude,
  longitude
) => {
  return getDayNight(
    date,
    latitude,
    longitude
  ) === "day";
};

export const isNight = (
  date,
  latitude,
  longitude
) => {
  return getDayNight(
    date,
    latitude,
    longitude
  ) === "night";
};

export const getSolarDayPhase = (
  date = new Date(),
  latitude,
  longitude
) => {
  const normalizedDate = date instanceof Date
    ? new Date(date.getTime())
    : new Date(date);

  if (
    Number.isNaN(normalizedDate.getTime()) ||
    !validateCoordinates(latitude, longitude)
  ) {
    return "unknown";
  }

  const events = getDailySolarEvents(
    normalizedDate,
    latitude,
    longitude
  );

  if (events.status === "polar-day") {
    return "polar-day";
  }

  if (events.status === "polar-night") {
    return "polar-night";
  }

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

  if (
    timestamp < events.sunrise
  ) {
    return "dawn";
  }

  if (
    timestamp < events.sunset
  ) {
    return "day";
  }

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

  if (!events) {
    return null;
  }

  return {
    date: events.date,
    status: events.status,
    sunrise: events.sunrise,
    sunset: events.sunset,
    civilDawn: events.civilDawn,
    civilDusk: events.civilDusk,
    solarNoon: events.solarNoon,
    daylightDuration:
      events.sunrise !== null &&
      events.sunset !== null
        ? events.sunset - events.sunrise
        : null,
  };
};

export const validateSolarCoordinates = (
  latitude,
  longitude
) => {
  return validateCoordinates(
    latitude,
    longitude
  );
};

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
  validateSolarCoordinates,
});
