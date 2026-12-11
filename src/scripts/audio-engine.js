

/*
  Mehrdad Moshtaqi Website
  Adaptive Soundscape Engine
  Version 1.0

  Responsibilities:
  - Music, ambience and sound effects
  - Adaptive Audio Ducking
  - Smooth volume transitions
  - Scene-based audio management
  - One-shot and looping audio
  - Per-track cooldowns
  - Web Audio API
*/

(() => {
  "use strict";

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
  let sceneTransitioning = false;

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

  async function loadBuffer(url) {
    if (!initialized) {
      throw new Error("Audio engine is not initialized.");
    }

    if (loadedBuffers.has(url)) {
      return loadedBuffers.get(url);
    }

    const response = await fetch(url);

    if (!response.ok) {
      throw new Error("Audio file could not be loaded: " + url);
    }

    const data = await response.arrayBuffer();

    const buffer = await audioContext.decodeAudioData(data);

    loadedBuffers.set(url, buffer);

    return buffer;
  }

  function isCoolingDown(id) {
    const until = cooldowns.get(id);

    return Boolean(until && Date.now() < until);
  }

  function startCooldown(id, duration = 0) {
    if (duration > 0) {
      cooldowns.set(
        id,
        Date.now() + duration * 1000
      );
    }
  }

  function applyDucking(enabled, duration) {
    if (!initialized) return;

    if (!DEFAULTS.ducking.enabled) return;

    duckingActive = enabled;

    const settings = DEFAULTS.ducking;

    const ambienceTarget = enabled
      ? settings.ambienceLevel
      : 1;

    const effectsTarget = enabled
      ? settings.effectsLevel
      : 1;

    const fadeTime = duration !== undefined
      ? duration
      : enabled
        ? settings.attack
        : settings.release;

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

  function updateBusVolumes(duration = 0.5) {
    if (!initialized) return;

    const duck = duckingActive
      ? DEFAULTS.ducking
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
      duckOthers = false,
      priority = 0,
      interruptible = true,
      playbackRate = 1,
      onEnded = null
    } = settings;

    if (!id || !src) {
      throw new Error("Track id and src are required.");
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

    const buffer = await loadBuffer(src);

    if (!audioEnabled || scene !== currentScene) {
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
        duckOthers
      },
      startedAt: Date.now(),
      stopping: false
    };

    collection.set(id, track);

    source.onended = () => {
      if (collection.get(id) === track) {
        collection.delete(id);
      }

      if (typeof onEnded === "function") {
        onEnded(id);
      }

      if (
        type === "music" &&
        duckOthers &&
        !hasDuckingMusic()
      ) {
        applyDucking(false);
      }
    };

    const startDelay = Math.max(0, delay);

    source.start(now() + startDelay);

    setGain(
      trackGain,
      clamp(volume),
      fadeIn
    );

    if (type === "music" && duckOthers) {
      applyDucking(true);
    }

    startCooldown(id, cooldown);

    return true;
  }

  function hasDuckingMusic() {
    for (const track of activeMusic.values()) {
      if (
        track.settings.duckOthers &&
        !track.stopping
      ) {
        return true;
      }
    }

    return false;
  }

  function stopTrack(type, id, duration) {
    const collection = getCollection(type);
    const track = collection.get(id);

    if (!track || track.stopping) return false;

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
      } catch (_) {}

      if (collection.get(id) === track) {
        collection.delete(id);
      }

      if (
        type === "music" &&
        track.settings.duckOthers &&
        !hasDuckingMusic()
      ) {
        applyDucking(false);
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

  async function setScene(
    scene,
    options = {}
  ) {
    const {
      group = scene,
      transitionDuration = DEFAULTS.transition.duration,
      preserveRelatedAmbience = true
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

    stopCollection(
      "music",
      transitionDuration
    );

    stopCollection(
      "effects",
      Math.min(1, transitionDuration)
    );

    currentScene = scene;
    currentSceneGroup = group;

    if (!hasDuckingMusic()) {
      applyDucking(false, transitionDuration);
    }

    window.setTimeout(() => {
      sceneTransitioning = false;
    }, transitionDuration * 1000);

  }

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

  function setDuckingProfile(profile = {}) {
    Object.assign(
      DEFAULTS.ducking,
      profile
    );

    if (duckingActive) {
      applyDucking(true, profile.attack);
    }
  }

  function getState() {
    return {
      initialized,
      unlocked,
      audioEnabled,

      currentScene,
      currentSceneGroup,

      sceneTransitioning,
      duckingActive,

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

  function clearBufferCache() {
    loadedBuffers.clear();
  }

  window.MMehrdadAudio = Object.freeze({
    initialize,
    unlock,
    enable,
    disable,

    playMusic,
    playAmbience,
    playEffect,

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
