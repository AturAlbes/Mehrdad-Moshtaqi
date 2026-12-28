

export const clamp = (value, min = 0, max = 1) => {
  const number = Number(value);

  return Math.min(
    max,
    Math.max(
      min,
      Number.isFinite(number) ? number : min
    )
  );
};

export const safeCall = (fn, ...args) => {
  try {
    return typeof fn === "function"
      ? fn(...args)
      : undefined;
  } catch {
    return undefined;
  }
};

export const vec3 = (value = {}) => ({
  x: Number.isFinite(+value.x) ? +value.x : 0,
  y: Number.isFinite(+value.y) ? +value.y : 0,
  z: Number.isFinite(+value.z) ? +value.z : 0
});

export function ramp(param, value, context, seconds = 0.05) {
  if (!param) return;

  const now = context.currentTime;
  const end = now + Math.max(0, Number(seconds) || 0);

  param.cancelScheduledValues(now);
  param.setValueAtTime(param.value, now);

  if (end > now) {
    param.linearRampToValueAtTime(value, end);
  } else {
    param.setValueAtTime(value, now);
  }
}

export function disconnect(node) {
  try {
    node?.disconnect();
  } catch {
    // Already disconnected.
  }
}

export function resolveAssetUrl(src, baseUrl = "") {
  const fallbackBase =
    typeof document !== "undefined"
      ? document.baseURI
      : "http://localhost/";

  const url = new URL(
    src,
    baseUrl || fallbackBase
  );

  if (
    !/^https?:$/.test(url.protocol) &&
    url.protocol !== "blob:"
  ) {
    throw new TypeError(
      `Unsupported audio URL protocol: ${url.protocol}`
    );
  }

  return url.href;
}

export function randomDelay(min, max) {
  const low = Math.max(0, Number(min) || 0);
  const high = Math.max(low, Number(max) || low);
  return low + Math.random() * (high - low);
}
