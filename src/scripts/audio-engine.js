

/*
  Mehrdad Moshtaqi Website
  Adaptive Soundscape Engine
  Version 1.2

  Responsibilities:
  - Music, ambience and sound effects
  - Per-track Adaptive Audio Ducking
  - Smooth volume transitions
  - Scene-based audio management
  - One-shot and looping audio
  - Per-track cooldowns (after playback end)
  - LRU Buffer Cache (maximum 5 buffers)
  - Web Audio API
  - Audio Preloading
*/

(() => {
  "use strict";

  // ==========================================
  // DEFAULT SETTINGS
  // ==========================================

  const DEFAULTS = {
    masterVolume: 1,

    musicVolume: 0.65,
    ambienceVolume: 0.75,
    effectsVolume: 1,

    fadeDuration: 4,

    ducking: {
      enabled: true,
      ambienceLevel: 0.45,
      effectsLevel: 0.8,
      attack: 1.5,
      release: 3
    },

    transition: {
      duration: 5
    }
  };

  const MAX_BUFFER_CACHE = 5;

  // ==========================================
  // AUDIO ENGINE STATE
  // ==========================================

  let audioContext = null;
  let masterGain = null;

  let musicBus = null;
  let ambienceBus = null;
  let effectsBus = null;

  let initialized = false;
  let unlocked = false;

  let currentScene = "home";
  let currentSceneGroup = "home";

  let audioEnabled = false;

  let musicVolume = DEFAULTS.musicVolume;
  let ambienceVolume = DEFAULTS.ambienceVolume;
  let effectsVolume = DEFAULTS.effectsVolume;
  let masterVolume = DEFAULTS.masterVolume;

  let activeMusic = new Map();
  let activeAmbience = new Map();
  let activeEffects = new Map();

  let cooldowns = new Map();
  let loadedBuffers = new Map();

  let duckingActive = false;
  let activeDuckingTrack = null;

  let sceneTransitioning = false;

  // ==========================================
  // UTILITIES
  // ==========================================

  const clamp = (value, min = 0, max = 1) =>
    Math.min(max, Math.max(min, Number(value) || 0));

  function now() {
    return audioContext ? audioContext.currentTime : 0;
  }

  function createGain(value = 1) {
    const gain = audioContext.createGain();
    gain.gain.value = value;
    return gain;
  }

  function setGain(gainNode, value, duration = 0) {
    if (!audioContext || !gainNode) return;

    const target = clamp(value);
    const parameter = gainNode.gain;
    const time = now();

    parameter.cancelScheduledValues(time);
    parameter.setValueAtTime(parameter.value, time);

    if (duration > 0) {
      parameter.linearRampToValueAtTime(
        target,
        time + duration
      );
    } else {
      parameter.setValueAtTime(target, time);
    }
  }

  // ==========================================
  // AUDIO GRAPH
  // ==========================================

  function createAudioGraph() {
    audioContext = new (
      window.AudioContext ||
      window.webkitAudioContext
    )();

    masterGain = createGain(masterVolume);

    musicBus = createGain(musicVolume);
    ambienceBus = createGain(ambienceVolume);
    effectsBus = createGain(effectsVolume);

    musicBus.connect(masterGain);
    ambienceBus.connect(masterGain);
    effectsBus.connect(masterGain);

    masterGain.connect(audioContext.destination);

    initialized = true;
  }

  async function initialize() {
    if (!initialized) {
      createAudioGraph();
    }

    if (audioContext.state === "suspended") {
      await audioContext.resume();
    }

    unlocked = audioContext.state === "running";

    return unlocked;
  }

  async function unlock() {
    const result = await initialize();

    if (result) {
      audioEnabled = true;
    }

    return result;
  }

  // ==========================================
  // AUDIO BUS MANAGEMENT
  // ==========================================

  function getBus(type) {
    switch (type) {
      case "music":
        return musicBus;

      case "ambience":
        return ambienceBus;

      case "effects":
        return effectsBus;

      default:
        throw new Error("Unknown audio bus: " + type);
    }
  }

  function getVolume(type) {
    switch (type) {
      case "music":
        return musicVolume;

      case "ambience":
        return ambienceVolume;

      case "effects":
        return effectsVolume;

      default:
        return 1;
    }
  }

  function getCollection(type) {
    switch (type) {
      case "music":
        return activeMusic;

      case "ambience":
        return activeAmbience;

      case "effects":
        return activeEffects;

      default:
        throw new Error("Unknown audio collection: " + type);
    }
  }

  // ==========================================
  // LRU BUFFER CACHE
  // Maximum 5 buffers
  // ==========================================

  async function loadBuffer(url) {
    if (!initialized) {
      throw new Error("Audio engine is not initialized.");
    }

    if (loadedBuffers.has(url)) {
      const buffer = loadedBuffers.get(url);

      // Refresh recently used buffer
      loadedBuffers.delete(url);
      loadedBuffers.set(url, buffer);

      return buffer;
    }

    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(
        "Audio file could not be loaded: " + url
      );
    }

    const data = await response.arrayBuffer();

    const buffer = await audioContext.decodeAudioData(data);

    // Remove least recently used buffer
    if (loadedBuffers.size >= MAX_BUFFER_CACHE) {
      const oldestKey = loadedBuffers.keys().next().value;

      loadedBuffers.delete(oldestKey);
    }

    loadedBuffers.set(url, buffer);

    return buffer;
  }

  // ==========================================
  // AUDIO PRELOADING
  // ==========================================

  async function preloadTrack(src) {
    if (!src) {
      throw new Error("Audio source is required.");
    }

    return loadBuffer(src);
  }

  // ==========================================
  // COOLDOWN MANAGEMENT
  // ==========================================

  function isCoolingDown(id) {
    const until = cooldowns.get(id);

    return Boolean(
      until && Date.now() < until
    );
  }

  function startCooldown(id, duration = 0) {
    if (duration > 0) {
      cooldowns.set(
        id,
        Date.now() + duration * 1000
      );
    }
  }

  // ==========================================
  // PER-TRACK DUCKING
  // ==========================================

  function applyDucking(track, enabled, duration) {
    if (!initialized) return;

    if (enabled && !DEFAULTS.ducking.enabled) {
      return;
    }

    const settings = track?.settings?.duckOthers;

    if (enabled && !settings) {
      return;
    }

    duckingActive = enabled;

    activeDuckingTrack = enabled
      ? track.id
      : null;

    const ambienceTarget = enabled
      ? clamp(settings.ambienceLevel)
      : 1;

    const effectsTarget = enabled
      ? clamp(settings.effectsLevel)
      : 1;

    const fadeTime = duration !== undefined
      ? Math.max(0, duration)
      : enabled
        ? settings.attack
        : DEFAULTS.ducking.release;

    setGain(
      ambienceBus,
      ambienceVolume * ambienceTarget,
      fadeTime
    );

    setGain(
      effectsBus,
      effectsVolume * effectsTarget,
      fadeTime
    );
  }

  // ==========================================
  // BUS VOLUME UPDATE
  // ==========================================

  function updateBusVolumes(duration = 0.5) {
    if (!initialized) return;

    const duckTrack = activeDuckingTrack
      ? activeMusic.get(activeDuckingTrack)
      : null;

    const duck = duckingActive
      ? duckTrack?.settings?.duckOthers
      : null;

    setGain(
      musicBus,
      musicVolume,
      duration
    );

    setGain(
      ambienceBus,
      ambienceVolume * (
        duck ? duck.ambienceLevel : 1
      ),
      duration
    );

    setGain(
      effectsBus,
      effectsVolume * (
        duck ? duck.effectsLevel : 1
      ),
      duration
    );

    setGain(
      masterGain,
      masterVolume,
      duration
    );
  }

  // ==========================================
  // TRACK PLAYBACK
  // ==========================================

  async function playTrack(type, settings = {}) {
    if (!initialized || !audioEnabled || !unlocked) {
      return false;
    }

    const {
      id,
      src,
      loop = false,
      volume = 1,
      fadeIn = DEFAULTS.fadeDuration,
      fadeOut = DEFAULTS.fadeDuration,
      cooldown = 0,
      scene = currentScene,
      delay = 0,
      duckOthers = null,
      priority = 0,
      interruptible = true,
      playbackRate = 1,
      onEnded = null
    } = settings;

    if (!id || !src) {
      throw new Error(
        "Track id and src are required."
      );
    }

    if (isCoolingDown(id)) {
      return false;
    }

    if (scene !== currentScene) {
      return false;
    }

    const collection = getCollection(type);

    if (collection.has(id)) {
      return false;
    }

    // Load audio buffer
    const buffer = await loadBuffer(src);

    // Validate state after async loading
    if (!audioEnabled || scene !== currentScene) {
      return false;
    }

    if (collection.has(id) || isCoolingDown(id)) {
      return false;
    }

    const source = audioContext.createBufferSource();
    const trackGain = createGain(0);

    source.buffer = buffer;
    source.loop = Boolean(loop);

    source.playbackRate.value = clamp(
      playbackRate,
      0.25,
      4
    );

    source.connect(trackGain);
    trackGain.connect(getBus(type));

    // Normalize individual ducking profile
    const duckingProfile = duckOthers &&
      typeof duckOthers === "object"
      ? {
          ambienceLevel: clamp(
            duckOthers.ambienceLevel ?? DEFAULTS.ducking.ambienceLevel
          ),

          effectsLevel: clamp(
            duckOthers.effectsLevel ?? DEFAULTS.ducking.effectsLevel
          ),

          attack: Math.max(
            0,
            Number(
              duckOthers.attack ?? DEFAULTS.ducking.attack
            ) || 0
          ),

          release: Math.max(
            0,
            Number(
              duckOthers.release ?? DEFAULTS.ducking.release
            ) || 0
          )
        }
      : null;

    const track = {
      id,
      type,
      source,
      gain: trackGain,

      settings: {
        volume: clamp(volume),
        fadeOut,
        cooldown,
        priority,
        interruptible,
        duckOthers: duckingProfile
      },

      startedAt: Date.now(),
      stopping: false
    };

    collection.set(id, track);

    // ========================================
    // PLAYBACK END
    // ========================================

    source.onended = () => {
      if (collection.get(id) === track) {
        collection.delete(id);
      }

      // Cooldown starts after playback ends
      startCooldown(id, cooldown);

      if (typeof onEnded === "function") {
        onEnded(id);
      }

      // Restore or transfer ducking
      if (
        type === "music" &&
        track.settings.duckOthers &&
        activeDuckingTrack === id
      ) {
        const nextTrack = [...activeMusic.values()]
          .find(item =>
            item.settings.duckOthers &&
            !item.stopping
          );

        if (nextTrack) {
          applyDucking(nextTrack, true);
        } else {
          applyDucking(null, false);
        }
      }
    };

    // ========================================
    // START PLAYBACK
    // ========================================

    const startDelay = Math.max(0, delay);

    source.start(now() + startDelay);

    setGain(
      trackGain,
      clamp(volume),
      fadeIn
    );

    if (
      type === "music" &&
      track.settings.duckOthers
    ) {
      applyDucking(track, true);
    }

    return true;
  }

  // ==========================================
  // TRACK STOPPING
  // ==========================================

  function stopTrack(type, id, duration) {
    const collection = getCollection(type);

    const track = collection.get(id);

    if (!track || track.stopping) {
      return false;
    }

    track.stopping = true;

    const fadeTime = Math.max(
      0,
      duration !== undefined
        ? duration
        : track.settings.fadeOut
    );

    setGain(
      track.gain,
      0,
      fadeTime
    );

    window.setTimeout(() => {
      try {
        track.source.stop();
      } catch (_) {
        // Source may already have ended
      }
    }, fadeTime * 1000 + 80);

    return true;
  }

  function stopCollection(type, duration) {
    const collection = getCollection(type);

    for (const id of collection.keys()) {
      stopTrack(type, id, duration);
    }
  }

  // ==========================================
  // PUBLIC PLAYBACK METHODS
  // ==========================================

  async function playMusic(settings) {
    return playTrack("music", settings);
  }

  async function playAmbience(settings) {
    return playTrack("ambience", {
      loop: true,
      ...settings
    });
  }

  async function playEffect(settings) {
    return playTrack("effects", {
      loop: false,
      ...settings
    });
  }

  // ==========================================
  // PUBLIC STOP METHODS
  // ==========================================

  function stopMusic(id, duration) {
    if (id) {
      return stopTrack("music", id, duration);
    }

    stopCollection("music", duration);

    return true;
  }

  function stopAmbience(id, duration) {
    if (id) {
      return stopTrack("ambience", id, duration);
    }

    stopCollection("ambience", duration);

    return true;
  }

  function stopEffect(id, duration) {
    if (id) {
      return stopTrack("effects", id, duration);
    }

    stopCollection("effects", duration);

    return true;
  }

  // ==========================================
  // SCENE MANAGEMENT
  // ==========================================

  async function setScene(scene, options = {}) {
    const {
      group = scene,

      transitionDuration =
        DEFAULTS.transition.duration,

      preserveRelatedAmbience = true,

      stopMusic: shouldStopMusic = true

    } = options;

    if (!scene || scene === currentScene) {
      currentSceneGroup = group || currentSceneGroup;
      return;
    }

    sceneTransitioning = true;

    const previousGroup = currentSceneGroup;

    const sameGroup = previousGroup === group;

    const keepAmbience = (
      preserveRelatedAmbience &&
      sameGroup
    );

    if (!keepAmbience) {
      stopCollection(
        "ambience",
        transitionDuration
      );
    }

    // Music can optionally survive scene changes
    if (shouldStopMusic) {
      stopCollection(
        "music",
        transitionDuration
      );
    }

    // Stop only looping effects
    for (const [id, track] of activeEffects) {
      if (track.source.loop) {
        stopTrack(
          "effects",
          id,
          Math.min(1, transitionDuration)
        );
      }
    }

    currentScene = scene;
    currentSceneGroup = group;

    if (shouldStopMusic) {
      applyDucking(
        null,
        false,
        transitionDuration
      );
    }

    window.setTimeout(() => {
      sceneTransitioning = false;
    }, transitionDuration * 1000);
  }

  // ==========================================
  // VOLUME CONTROLS
  // ==========================================

  function setMusicVolume(value) {
    musicVolume = clamp(value);
    updateBusVolumes();
  }

  function setAmbienceVolume(value) {
    ambienceVolume = clamp(value);
    updateBusVolumes();
  }

  function setEffectsVolume(value) {
    effectsVolume = clamp(value);
    updateBusVolumes();
  }

  function setMasterVolume(value) {
    masterVolume = clamp(value);
    updateBusVolumes();
  }

  // ==========================================
  // GLOBAL DUCKING PROFILE
  // ==========================================

  function setDuckingProfile(profile = {}) {
    Object.assign(
      DEFAULTS.ducking,
      profile
    );

    if (duckingActive && activeDuckingTrack) {
      const track = activeMusic.get(activeDuckingTrack);

      if (track) {
        applyDucking(
          track,
          true,
          profile.attack
        );
      }
    }
  }

  // ==========================================
  // ENGINE STATE
  // ==========================================

  function getState() {
    const currentTime = Date.now();

    const cooldownState = {};

    for (const [id, until] of cooldowns.entries()) {
      const remaining = Math.max(
        0,
        (until - currentTime) / 1000
      );

      if (remaining > 0) {
        cooldownState[id] = Number(
          remaining.toFixed(2)
        );
      } else {
        cooldowns.delete(id);
      }
    }

    return {
      initialized,
      unlocked,
      audioEnabled,

      currentScene,
      currentSceneGroup,

      sceneTransitioning,
      duckingActive,

      activeDuckingTrack,

      bufferCacheSize: loadedBuffers.size,

      cooldowns: cooldownState,

      volumes: {
        master: masterVolume,
        music: musicVolume,
        ambience: ambienceVolume,
        effects: effectsVolume
      },

      active: {
        music: [...activeMusic.keys()],
        ambience: [...activeAmbience.keys()],
        effects: [...activeEffects.keys()]
      }
    };
  }

  // ==========================================
  // ENGINE ENABLE / DISABLE
  // ==========================================

  async function enable() {
    const success = await unlock();

    if (success) {
      audioEnabled = true;
      updateBusVolumes();
    }

    return success;
  }

  function disable() {
    audioEnabled = false;

    stopCollection("music", 1);
    stopCollection("ambience", 1);
    stopCollection("effects", 0.3);
  }

  // ==========================================
  // BUFFER CACHE MANAGEMENT
  // ==========================================

  function clearBufferCache() {
    loadedBuffers.clear();
  }

  // ==========================================
  // PUBLIC API
  // ==========================================

  window.MMehrdadAudio = Object.freeze({

    initialize,
    unlock,
    enable,
    disable,

    playMusic,
    playAmbience,
    playEffect,

    preloadTrack,

    stopMusic,
    stopAmbience,
    stopEffect,

    setScene,

    setMusicVolume,
    setAmbienceVolume,
    setEffectsVolume,
    setMasterVolume,

    setDuckingProfile,

    getState,
    clearBufferCache

  });

})();
