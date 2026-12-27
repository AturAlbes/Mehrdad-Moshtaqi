/*
 * Mehrdad Moshtaqi Website
 * Image State
 * Version: 1.0.0
 *
 * Manages per-request loading state for images including request identity,
 * lifecycle status, and stale request protection.
 *
 * Features:
 * - Unique request ID generation per image load.
 * - Per-slot current request tracking.
 * - Lifecycle status (idle, loading, loaded, error).
 * - Stale request protection via isCurrent and invalidate.
 * - State lookup by request ID or slot name.
 * - Safe removal and global clear.
 * - Event Bus integration with image:state:change event.
 * - No persistent storage (in-memory only, page-scoped).
 * - Safe null returns for invalid or missing requests.
 */

import { publish } from "../../core/event-bus.js";
import { reportError } from "../../core/error-handler.js";
import { now } from "../../utilities/date-utils.js";

const ERROR_SOURCE = "image-state";
const STATE_CHANGE_EVENT = "image:state:change";

const VALID_STATUSES = ["idle", "loading", "loaded", "error"];

const requests = new Map();
const currentBySlot = new Map();
let requestCounter = { value: 0 };

function createRequestId() {
  requestCounter.value += 1;
  return `img_req_${requestCounter.value}`;
}

function isValidRequestId(requestId) {
  return typeof requestId === "string" && requestId.length > 0;
}

function isValidStatus(status) {
  return VALID_STATUSES.includes(status);
}

function isValidSlot(slot) {
  return typeof slot === "string" && slot.length > 0;
}

function reportStateError(message, code, details) {
  reportError({
    level: "system",
    source: ERROR_SOURCE,
    message,
    code,
    details,
  });
}

function publishChange(entry, extra) {
  publish(STATE_CHANGE_EVENT, {
    requestId: entry.requestId,
    slot: entry.slot,
    status: entry.status,
    timestamp: entry.timestamp,
    ...extra,
  });
}

export function createRequest(source, slot) {
  if (!isValidSlot(slot)) {
    reportStateError(
      "createRequest called with invalid slot",
      "IMAGE_STATE_INVALID_SLOT",
      { slot }
    );
    return null;
  }

  const previousRequestId = currentBySlot.get(slot);
  if (previousRequestId) {
    invalidate(previousRequestId);
  }

  const requestId = createRequestId();

  const entry = {
    requestId,
    slot,
    source: source || null,
    status: "idle",
    selectedFormat: source && source.preferredFormat ? source.preferredFormat : null,
    naturalWidth: 0,
    naturalHeight: 0,
    error: null,
    fallback: null,
    timestamp: Math.floor(now().getTime() / 1000),
    active: true,
  };

  requests.set(requestId, entry);
  currentBySlot.set(slot, requestId);

  return entry;
}

export function updateStatus(requestId, status, extra) {
  if (!isValidRequestId(requestId)) {
    return null;
  }

  if (!isValidStatus(status)) {
    reportStateError(
      `Invalid status: ${status}`,
      "IMAGE_STATE_INVALID_STATUS",
      { requestId, status }
    );
    return null;
  }

  const entry = requests.get(requestId);
  if (!entry) {
    return null;
  }

  if (!entry.active) {
    return null;
  }

  entry.status = status;

  if (extra && typeof extra === "object") {
    if (typeof extra.selectedFormat === "string") {
      entry.selectedFormat = extra.selectedFormat;
    }
    if (typeof extra.naturalWidth === "number") {
      entry.naturalWidth = extra.naturalWidth;
    }
    if (typeof extra.naturalHeight === "number") {
      entry.naturalHeight = extra.naturalHeight;
    }
    if ("error" in extra) {
      entry.error = extra.error;
    }
    if ("fallback" in extra) {
      entry.fallback = extra.fallback;
    }
  }

  publishChange(entry, extra);

  return entry;
}

export function getState(requestId) {
  if (!isValidRequestId(requestId)) {
    return null;
  }
  return requests.get(requestId) || null;
}

export function getStateBySlot(slot) {
  if (!isValidSlot(slot)) {
    return null;
  }
  const requestId = currentBySlot.get(slot);
  if (!requestId) {
    return null;
  }
  return requests.get(requestId) || null;
}

export function isCurrent(requestId) {
  if (!isValidRequestId(requestId)) {
    return false;
  }
  const entry = requests.get(requestId);
  if (!entry) {
    return false;
  }
  return entry.active === true;
}

export function invalidate(requestId) {
  if (!isValidRequestId(requestId)) {
    return false;
  }
  const entry = requests.get(requestId);
  if (!entry) {
    return false;
  }
  if (!entry.active) {
    return false;
  }

  entry.active = false;

  const currentId = currentBySlot.get(entry.slot);
  if (currentId === requestId) {
    currentBySlot.delete(entry.slot);
  }

  return true;
}

export function remove(requestId) {
  if (!isValidRequestId(requestId)) {
    return false;
  }
  const entry = requests.get(requestId);
  if (!entry) {
    return false;
  }

  const currentId = currentBySlot.get(entry.slot);
  if (currentId === requestId) {
    currentBySlot.delete(entry.slot);
  }

  entry.active = false;
  requests.delete(requestId);

  return true;
}

export function clear() {
  for (const entry of requests.values()) {
    entry.active = false;
  }
  requests.clear();
  currentBySlot.clear();
}

export function getAllStates() {
  return Array.from(requests.values());
}

export function getCount() {
  return requests.size;
}

export function getValidStatuses() {
  return VALID_STATUSES.slice();
}
