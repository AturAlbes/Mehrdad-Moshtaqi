/*
 * Mehrdad Moshtaqi Website
 * Lifecycle Manager
 * Version: 1.0.0
 *
 * Provides centralized system lifecycle management with tiered initialization,
 * dependency resolution, and fault isolation.
 *
 * Features:
 * - System registration with tier and dependency declaration.
 * - Automatic initialization ordering based on tier and dependencies.
 * - Dependency readiness validation before initialization.
 * - Fault isolation with tier-aware failure handling.
 * - System status tracking (registered, initializing, ready, error, destroyed).
 * - Graceful destruction in reverse order.
 * - Event Bus integration for lifecycle notifications.
 * - Error Handler integration for failure reporting.
 * - Safe re-initialization guard.
 * - Status inspection helpers.
 */

import { publish } from "./event-bus.js";
import { reportError } from "./error-handler.js";

const LIFECYCLE_EVENT = "core:lifecycle:change";
const CRITICAL_TIER = 0;

const STATUS = {
  REGISTERED: "registered",
  INITIALIZING: "initializing",
  READY: "ready",
  ERROR: "error",
  DESTROYED: "destroyed",
};

const systems = new Map();
let initInProgress = false;
let initCompleted = false;

function isValidName(name) {
  return typeof name === "string" && name.length > 0;
}

function isValidTier(tier) {
  return typeof tier === "number" && Number.isInteger(tier) && tier >= 0;
}

function isValidDependencies(deps) {
  return Array.isArray(deps) && deps.every((dep) => typeof dep === "string");
}

function isValidSystem(system) {
  return (
    system &&
    typeof system === "object" &&
    typeof system.initialize === "function"
  );
}

function publishChange(name, status, extra) {
  publish(LIFECYCLE_EVENT, {
    name,
    status,
    timestamp: Date.now(),
    ...extra,
  });
}

function areDependenciesReady(dependencies) {
  for (const depName of dependencies) {
    if (!systems.has(depName)) {
      return { ready: false, reason: `Dependency "${depName}" is not registered.` };
    }
    const dep = systems.get(depName);
    if (dep.status !== STATUS.READY) {
      return {
        ready: false,
        reason: `Dependency "${depName}" is not ready (status: ${dep.status}).`,
      };
    }
  }
  return { ready: true };
}

function sortSystemsByTier() {
  return Array.from(systems.values()).sort((a, b) => {
    if (a.tier !== b.tier) {
      return a.tier - b.tier;
    }
    return a.registrationOrder - b.registrationOrder;
  });
}

function sortSystemsForDestroy() {
  return Array.from(systems.values()).sort((a, b) => {
    if (a.tier !== b.tier) {
      return b.tier - a.tier;
    }
    return b.registrationOrder - a.registrationOrder;
  });
}

async function initializeSystem(entry) {
  if (entry.status === STATUS.READY) {
    return true;
  }

  const depCheck = areDependenciesReady(entry.dependencies);
  if (!depCheck.ready) {
    entry.status = STATUS.ERROR;
    entry.lastError = depCheck.reason;
    publishChange(entry.name, STATUS.ERROR, { reason: depCheck.reason });

    reportError({
      level: "system",
      source: "lifecycle-manager",
      message: `Cannot initialize "${entry.name}": ${depCheck.reason}`,
      code: "LIFECYCLE_DEPENDENCY_NOT_READY",
      details: { name: entry.name, dependencies: entry.dependencies },
    });

    return false;
  }

  entry.status = STATUS.INITIALIZING;
  publishChange(entry.name, STATUS.INITIALIZING);

  try {
    await entry.system.initialize();
    entry.status = STATUS.READY;
    entry.lastError = null;
    publishChange(entry.name, STATUS.READY);
    return true;
  } catch (error) {
    entry.status = STATUS.ERROR;
    entry.lastError = error;
    publishChange(entry.name, STATUS.ERROR, { error });

    reportError({
      level: entry.tier === CRITICAL_TIER ? "critical" : "system",
      source: "lifecycle-manager",
      message: `Failed to initialize "${entry.name}"`,
      code: "LIFECYCLE_INIT_FAILED",
      details: { name: entry.name, tier: entry.tier },
      error,
    });

    return false;
  }
}

async function destroySystem(entry) {
  if (entry.status === STATUS.DESTROYED) {
    return true;
  }

  if (typeof entry.system.destroy !== "function") {
    entry.status = STATUS.DESTROYED;
    publishChange(entry.name, STATUS.DESTROYED);
    return true;
  }

  try {
    await entry.system.destroy();
    entry.status = STATUS.DESTROYED;
    entry.lastError = null;
    publishChange(entry.name, STATUS.DESTROYED);
    return true;
  } catch (error) {
    entry.status = STATUS.ERROR;
    entry.lastError = error;
    publishChange(entry.name, STATUS.ERROR, { error });

    reportError({
      level: "system",
      source: "lifecycle-manager",
      message: `Failed to destroy "${entry.name}"`,
      code: "LIFECYCLE_DESTROY_FAILED",
      details: { name: entry.name },
      error,
    });

    return false;
  }
}

export function register(name, system, options) {
  if (!isValidName(name)) {
    if (typeof console !== "undefined" && console.warn) {
      console.warn("[LifecycleManager] register called with invalid name:", name);
    }
    return false;
  }

  if (!isValidSystem(system)) {
    if (typeof console !== "undefined" && console.warn) {
      console.warn(
        `[LifecycleManager] register("${name}") called with invalid system object.`
      );
    }
    return false;
  }

  if (systems.has(name)) {
    if (typeof console !== "undefined" && console.warn) {
      console.warn(`[LifecycleManager] System "${name}" is already registered.`);
    }
    return false;
  }

  const opts = options || {};
  const tier = isValidTier(opts.tier) ? opts.tier : 99;
  const dependencies = isValidDependencies(opts.dependencies)
    ? opts.dependencies.slice()
    : [];

  const entry = {
    name,
    system,
    tier,
    dependencies,
    status: STATUS.REGISTERED,
    lastError: null,
    registrationOrder: systems.size + 1,
  };

  systems.set(name, entry);
  publishChange(name, STATUS.REGISTERED);
  return true;
}

export async function init() {
  if (initInProgress) {
    if (typeof console !== "undefined" && console.warn) {
      console.warn("[LifecycleManager] Initialization already in progress.");
    }
    return false;
  }

  if (initCompleted) {
    if (typeof console !== "undefined" && console.warn) {
      console.warn("[LifecycleManager] Initialization already completed.");
    }
    return true;
  }

  initInProgress = true;

  const ordered = sortSystemsByTier();
  let criticalFailure = false;

  for (const entry of ordered) {
    if (criticalFailure) {
      break;
    }

    const success = await initializeSystem(entry);

    if (!success && entry.tier === CRITICAL_TIER) {
      criticalFailure = true;
      reportError({
        level: "critical",
        source: "lifecycle-manager",
        message: `Critical system "${entry.name}" failed. Halting initialization.`,
        code: "LIFECYCLE_CRITICAL_FAILURE",
        details: { name: entry.name },
      });
    }
  }

  initInProgress = false;
  initCompleted = !criticalFailure;

  return !criticalFailure;
}

export async function destroy() {
  const ordered = sortSystemsForDestroy();

  for (const entry of ordered) {
    if (entry.status === STATUS.READY || entry.status === STATUS.ERROR) {
      await destroySystem(entry);
    }
  }

  initCompleted = false;
}

export function getStatus(name) {
  if (!isValidName(name) || !systems.has(name)) {
    return null;
  }
  return systems.get(name).status;
}

export function isReady(name) {
  return getStatus(name) === STATUS.READY;
}

export function getAllStatuses() {
  const result = {};
  for (const [name, entry] of systems.entries()) {
    result[name] = {
      status: entry.status,
      tier: entry.tier,
      dependencies: entry.dependencies.slice(),
      lastError: entry.lastError ? String(entry.lastError) : null,
    };
  }
  return result;
}

export function getRegisteredNames() {
  return Array.from(systems.keys());
}

export function isInitializationComplete() {
  return initCompleted;
}

export function isInitializationInProgress() {
  return initInProgress;
}

export function getStatusConstants() {
  return { ...STATUS };
}
