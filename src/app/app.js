/*
 * Mehrdad Moshtaqi Website
 * Application Orchestrator
 * Version: 1.0.0
 *
 * Main entry point for the application. Registers all systems in the
 * Lifecycle Manager, boots them in dependency order, and exposes
 * boot state and shutdown control.
 *
 * Features:
 * - Central registration of all 14 core systems.
 * - Tiered initialization with real dependency declarations.
 * - Boot state tracking (booted, bootedAt, systems, errors).
 * - Shutdown with full lifecycle teardown.
 * - Safe system wrappers for systems without init.
 * - Audio options passthrough from the entry point.
 * - Error capture per system during boot.
 * - Idempotent boot (calling boot twice is safe).
 */

import * as lifecycle from "../core/lifecycle-manager.js";
import * as audioFeature from "../features/audio/audio-feature.js";
import * as themeEngine from "../engines/environment/theme-engine.js";
import * as seasonEngine from "../engines/environment/season-engine.js";
import * as clockSync from "../engines/environment/clock-sync.js";
import * as mediaRegistry from "../engines/media/media-registry.js";
import * as imageEngine from "../engines/image/image-engine.js";
import * as videoEngine from "../engines/video/video-engine.js";

const bootState = {
  booted: false,
  bootedAt: 0,
  systems: {},
  errors: [],
};

let bootInProgress = false;

function noop() {}

function registerCore() {
  lifecycle.register("event-bus", { initialize: noop, destroy: noop }, {
    tier: 0,
    dependencies: [],
  });

  lifecycle.register("state-manager", { initialize: noop, destroy: noop }, {
    tier: 0,
    dependencies: ["event-bus"],
  });

  lifecycle.register("error-handler", { initialize: noop, destroy: noop }, {
    tier: 0,
    dependencies: ["event-bus"],
  });

  lifecycle.register("lifecycle-manager", { initialize: noop, destroy: noop }, {
    tier: 0,
    dependencies: ["event-bus", "state-manager", "error-handler"],
  });
}

function registerServices() {
  lifecycle.register("storage-service", { initialize: noop, destroy: noop }, {
    tier: 1,
    dependencies: ["error-handler"],
  });

  lifecycle.register("cache-service", { initialize: noop, destroy: noop }, {
    tier: 1,
    dependencies: ["error-handler"],
  });

  lifecycle.register("api-client", { initialize: noop, destroy: noop }, {
    tier: 1,
    dependencies: ["error-handler", "cache-service"],
  });
}

function registerEnvironment() {
  lifecycle.register(
    "theme-engine",
    {
      initialize: themeEngine.init,
      destroy: themeEngine.destroy,
    },
    {
      tier: 3,
      dependencies: ["state-manager", "event-bus", "storage-service"],
    }
  );

  lifecycle.register(
    "season-engine",
    {
      initialize: seasonEngine.init,
      destroy: seasonEngine.destroy,
    },
    {
      tier: 3,
      dependencies: [
        "event-bus",
        "state-manager",
        "error-handler",
        "api-client",
        "storage-service",
      ],
    }
  );

  lifecycle.register(
    "clock-sync",
    {
      initialize: clockSync.init,
      destroy: clockSync.destroy,
    },
    {
      tier: 3,
      dependencies: [
        "season-engine",
        "event-bus",
        "state-manager",
        "error-handler",
      ],
    }
  );
}

function registerMedia() {
  lifecycle.register(
    "media-registry",
    {
      initialize: mediaRegistry.init,
      destroy: mediaRegistry.destroy,
    },
    {
      tier: 4,
      dependencies: ["api-client", "cache-service", "error-handler"],
    }
  );
}

function registerEngines(audioOptions) {
  lifecycle.register(
    "image-engine",
    {
      initialize: noop,
      destroy: imageEngine.destroy,
    },
    {
      tier: 5,
      dependencies: ["media-registry", "error-handler"],
    }
  );

  lifecycle.register(
    "video-engine",
    {
      initialize: noop,
      destroy: videoEngine.destroy,
    },
    {
      tier: 5,
      dependencies: ["media-registry", "error-handler"],
    }
  );

  lifecycle.register(
    "audio-feature",
    {
      initialize: () => audioFeature.init(audioOptions),
      destroy: audioFeature.destroy,
    },
    {
      tier: 5,
      dependencies: ["media-registry", "error-handler"],
    }
  );
}

function registerAll(audioOptions) {
  registerCore();
  registerServices();
  registerEnvironment();
  registerMedia();
  registerEngines(audioOptions);
}

function snapshotSystems() {
  const statuses = lifecycle.getAllStatuses();
  const result = {};
  for (const name of Object.keys(statuses)) {
    result[name] = statuses[name].status;
  }
  return result;
}

export async function boot(options) {
  if (bootState.booted) {
    return {
      success: true,
      booted: true,
      bootedAt: bootState.bootedAt,
      systems: { ...bootState.systems },
      errors: [],
    };
  }

  if (bootInProgress) {
    return {
      success: false,
      booted: false,
      bootedAt: 0,
      systems: {},
      errors: [{ system: "orchestrator", error: "Boot already in progress" }],
    };
  }

  bootInProgress = true;
  bootState.errors = [];

  const opts = options && typeof options === "object" ? options : {};
  const audioOptions = opts.audio || {};

  try {
    registerAll(audioOptions);

    const success = await lifecycle.init();

    bootState.systems = snapshotSystems();

    const statuses = lifecycle.getAllStatuses();
    for (const name of Object.keys(statuses)) {
      const entry = statuses[name];
      if (entry.status === "error") {
        bootState.errors.push({
          system: name,
          error: entry.lastError || "Unknown error",
        });
      }
    }

    bootState.booted = success;
    bootState.bootedAt = success ? Math.floor(Date.now() / 1000) : 0;

    return {
      success,
      booted: bootState.booted,
      bootedAt: bootState.bootedAt,
      systems: { ...bootState.systems },
      errors: bootState.errors.slice(),
    };
  } catch (error) {
    bootState.errors.push({
      system: "orchestrator",
      error: error && error.message ? error.message : String(error),
    });

    return {
      success: false,
      booted: false,
      bootedAt: 0,
      systems: snapshotSystems(),
      errors: bootState.errors.slice(),
    };
  } finally {
    bootInProgress = false;
  }
}

export async function shutdown() {
  if (!bootState.booted && !bootInProgress) {
    return false;
  }

  try {
    await lifecycle.destroy();
  } finally {
    bootState.booted = false;
    bootState.bootedAt = 0;
    bootState.systems = {};
    bootState.errors = [];
  }

  return true;
}

export function isReady() {
  return bootState.booted;
}

export function getBootState() {
  return {
    booted: bootState.booted,
    bootedAt: bootState.bootedAt,
    systems: { ...bootState.systems },
    errors: bootState.errors.slice(),
  };
}

export function getSystemStatus(name) {
  if (typeof name !== "string" || name.length === 0) {
    return null;
  }
  return lifecycle.getStatus(name);
}
