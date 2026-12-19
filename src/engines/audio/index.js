

import { AudioContextManager } from "./core/AudioContextManager.js";
import { AudioEventBus } from "./core/AudioEventBus.js";
import { AudioMixer } from "./mixer/AudioMixer.js";
import { DuckingManager } from "./mixer/DuckingManager.js";
import { VoiceLimiter } from "./mixer/VoiceLimiter.js";
import { AudioBufferCache } from "./loading/AudioBufferCache.js";
import { TrackManager } from "./core/TrackManager.js";
import { SpatialAudioManager } from "./spatial/SpatialAudioManager.js";
import { AudioReverb } from "./spatial/AudioReverb.js";
import { MusicManager } from "./music/MusicManager.js";
import { AmbienceManager } from "./ambience/AmbienceManager.js";
import { AmbienceScheduler } from "./ambience/AmbienceScheduler.js";
import { NPCAudioManager } from "./npc/NPCAudioManager.js";
import { SceneAudioManager } from "./world/SceneAudioManager.js";

export function createMehrdadAudioEngine(options = {}) {
  const contextManager = new AudioContextManager(options);
  const events = new AudioEventBus();

  let context = null;
  let mixer = null;
  let cache = null;
  let ducking = null;
  let limiter = null;
  let tracks = null;
  let reverb = null;

  let managers = null;
  let initialized = false;
  let enabled = options.enabled !== false;
  let destroying = false;
  let enableOperation = 0;

  const ensure = () => {
    if (destroying) {
      throw new Error("Audio engine is being destroyed.");
    }

    if (initialized) return;

    context = contextManager.initialize();

    mixer = new AudioMixer(
      context,
      context.destination,
      {
        masterVolume: options.masterVolume ?? 1,
        buses: options.buses
      }
    );

    cache = new AudioBufferCache(context, {
      maxEntries: options.maxCacheEntries ?? 24,
      maxBytes: options.maxCacheBytes ?? 64 * 1024 * 1024,
      baseUrl: options.assetBaseUrl ?? ""
    });

    ducking = new DuckingManager(mixer);

    limiter = new VoiceLimiter({
      maxVoices: options.maxVoices ?? 32
    });

    tracks = new TrackManager({
      context,
      mixer,
      cache,
      ducking,
      limiter,
      events,
      canPlay: () => enabled && !destroying
    });

    reverb = new AudioReverb(context, mixer.master);

    events.on("track:ended", ({ id }) => {
      reverb?.detach(id);
    });

    initialized = true;
  };

  const ensureManagers = () => {
    ensure();

    if (managers) return managers;

    const spatial = new SpatialAudioManager(context, tracks);
    const music = new MusicManager(tracks);
    const ambience = new AmbienceManager(tracks, events);
    const scenes = new SceneAudioManager(engine);

    managers = {
      spatial,
      music,
      ambience,
      ambienceScheduler: new AmbienceScheduler(engine),
      npc: new NPCAudioManager(engine),
      scenes
    };

    return managers;
  };

  const engine = {
    version: "1.5.2",
    events,

    async unlock() {
      ensure();
      return contextManager.unlock();
    },

    async resume() {
      ensure();
      return contextManager.resume();
    },

    async suspend() {
      if (!initialized) return false;
      return contextManager.suspend();
    },

    async setEnabled(value) {
      const operation = ++enableOperation;

      enabled = Boolean(value);

      if (!enabled && initialized) {
        if (managers) {
          managers.ambienceScheduler.stopAll();
          managers.npc.stopAll();
        }

        tracks.stopAll(0.12, "audio-disabled");

        if (options.suspendWhenDisabled !== false) {
          await new Promise(resolve =>
            setTimeout(resolve, 180)
          );

          if (operation === enableOperation && !enabled) {
            await contextManager.suspend();
          }
        }
      } else if (
        enabled &&
        initialized &&
        contextManager.unlocked
      ) {
        await contextManager.resume();
      }

      events.emit("audio:enabled-changed", { enabled });

      return enabled;
    },

    get enabled() {
      return enabled;
    },

    get initialized() {
      return initialized;
    },

    get context() {
      ensure();
      return context;
    },

    get mixer() {
      ensure();
      return mixer;
    },

    get trackManager() {
      ensure();
      return tracks;
    },

    get cache() {
      ensure();
      return cache;
    },

    get ducking() {
      ensure();
      return ducking;
    },

    get reverb() {
      ensure();
      return reverb;
    },

    get spatial() {
      return ensureManagers().spatial;
    },

    get music() {
      return ensureManagers().music;
    },

    get ambience() {
      return ensureManagers().ambience;
    },

    get ambienceScheduler() {
      return ensureManagers().ambienceScheduler;
    },

    get npc() {
      return ensureManagers().npc;
    },

    get scenes() {
      return ensureManagers().scenes;
    },

    get effects() {
      ensure();

      return {
        play: effectOptions =>
          tracks.play({
            ...effectOptions,
            bus: effectOptions?.bus || "sfx"
          })
      };
    },

    setMasterVolume(value, seconds) {
      ensure();
      mixer.setMasterVolume(value, seconds);
    },

    setBusVolume(name, value, seconds) {
      ensure();
      mixer.setBusVolume(name, value, seconds);
    },

    getState() {
      return {
        version: "1.5.2",
        initialized,
        enabled,

        contextState:
          context?.state ?? "not-initialized",

        scene: managers
          ? { ...managers.scenes.current }
          : null,

        tracks: tracks
          ? tracks.getAll().map(track => ({
              id: track.id,
              bus: track.bus,
              state: track.state,
              sceneId: track.sceneId,
              npcId: track.npcId
            }))
          : [],

        pendingTracks: tracks?.pending.size ?? 0,

        cache: cache?.getStats() ?? null,
        voices: limiter?.getStats() ?? null
      };
    },

    async destroy() {
      if (destroying) return;

      destroying = true;
      ++enableOperation;

      try {
        if (managers) {
          managers.ambienceScheduler.stopAll();
          managers.npc.stopAll();
          managers.music.stop(0);
          managers.ambience.destroy();
          managers.scenes.reset();
        }

        tracks?.dispose("engine-destroy");

        ducking?.clear();
        reverb?.dispose();
        cache?.clear();
        mixer?.dispose();

        await contextManager.close();

      } finally {
        initialized = false;
        managers = null;

        context = null;
        mixer = null;
        cache = null;
        ducking = null;
        limiter = null;
        tracks = null;
        reverb = null;

        events.emit("audio:destroyed", {});
        events.clear();

        destroying = false;
      }
    }
  };

  return engine;
}

export default createMehrdadAudioEngine;
