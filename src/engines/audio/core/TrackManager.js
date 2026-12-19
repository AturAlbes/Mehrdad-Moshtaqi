

import { clamp, ramp, disconnect } from "./utils.js";
import { StereoWidthProcessor } from "../spatial/StereoWidthProcessor.js";

export class TrackManager {
  constructor({
    context,
    mixer,
    cache,
    ducking,
    limiter,
    events,
    canPlay = () => true
  }) {
    Object.assign(this, {
      context,
      mixer,
      cache,
      ducking,
      limiter,
      events,
      canPlay
    });

    this.tracks = new Map();
    this.pending = new Map();
    this.serial = 0;
  }

  async play(options = {}) {
    if (!this.canPlay()) {
      throw new Error("Audio is disabled.");
    }

    const id = options.id ?? `track-${++this.serial}`;

    if (
      typeof options.src !== "string" ||
      !options.src.trim()
    ) {
      throw new TypeError(
        `Track ${id} requires src.`
      );
    }

    this.stop(id, 0, "replaced");
    this.cancelPending(id);

    const controller = new AbortController();
    const token = { controller };

    this.pending.set(id, token);

    let buffer;

    try {
      buffer = await this.cache.load(
        options.src,
        { signal: controller.signal }
      );
    } catch (error) {
      if (this.pending.get(id) === token) {
        this.pending.delete(id);
      }

      throw error;
    }

    if (
      this.pending.get(id) !== token ||
      !this.canPlay()
    ) {
      throw new DOMException(
        "Track request cancelled.",
        "AbortError"
      );
    }

    this.pending.delete(id);

    return this.#start(id, buffer, options);
  }

  #start(id, buffer, options) {
    const busName = options.bus || "sfx";

    // Validate before allocating any Web Audio nodes.
    if (
      options.stereoWidth != null &&
      buffer.numberOfChannels < 2
    ) {
      throw new Error(
        "Stereo width requires stereo audio."
      );
    }

    const busNode = this.mixer.getBus(busName);

    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    const occlusionGain = this.context.createGain();
    const output = this.context.createGain();

    source.buffer = buffer;
    source.loop = Boolean(options.loop);

    source.playbackRate.value = clamp(
      options.playbackRate ?? 1,
      0.25,
      4
    );

    gain.gain.value = 0;
    occlusionGain.gain.value = 1;

    gain.connect(occlusionGain);

    let tail = occlusionGain;
    let spatialNode = null;
    let panNode = null;
    let widthProcessor = null;

    if (options.panning?.mode === "3d") {
      spatialNode = this.context.createPanner();

      const panning = options.panning;

      spatialNode.panningModel =
        panning.panningModel === "equalpower"
          ? "equalpower"
          : "HRTF";

      spatialNode.distanceModel = [
        "linear",
        "inverse",
        "exponential"
      ].includes(panning.distanceModel)
        ? panning.distanceModel
        : "inverse";

      spatialNode.refDistance = Math.max(
        0.001,
        Number(panning.refDistance ?? 1)
      );

      spatialNode.maxDistance = Math.max(
        spatialNode.refDistance,
        Number(panning.maxDistance ?? 100)
      );

      spatialNode.rolloffFactor = Math.max(
        0,
        Number(panning.rolloffFactor ?? 1)
      );

      const position = panning.position || {};

      if (spatialNode.positionX) {
        spatialNode.positionX.value = +position.x || 0;
        spatialNode.positionY.value = +position.y || 0;
        spatialNode.positionZ.value = +position.z || 0;
      } else {
        spatialNode.setPosition?.(
          +position.x || 0,
          +position.y || 0,
          +position.z || 0
        );
      }

      tail.connect(spatialNode);
      tail = spatialNode;

    } else if (options.panning?.mode === "stereo") {
      panNode = this.context.createStereoPanner();

      panNode.pan.value = clamp(
        options.panning.pan ?? 0,
        -1,
        1
      );

      tail.connect(panNode);
      tail = panNode;
    }

    if (options.stereoWidth != null) {
      widthProcessor = new StereoWidthProcessor(
        this.context,
        gain,
        options.stereoWidth
      );

      source.connect(widthProcessor.input);

    } else {
      source.connect(gain);
    }

    tail.connect(output);
    output.connect(busNode);

    const voiceId = this.limiter.acquire({
      id,
      priority: options.priority ?? 0,
      interruptible: options.interruptible !== false,
      onSteal: () => {
        this.stop(id, 0, "voice-stolen");
      }
    });

    if (!voiceId) {
      disconnect(source);
      disconnect(gain);
      disconnect(occlusionGain);
      disconnect(output);
      disconnect(spatialNode);
      disconnect(panNode);
      widthProcessor?.disconnect();

      throw new Error(
        "Maximum simultaneous audio voices reached."
      );
    }

    const track = {
      id,
      src: options.src,
      bus: busName,
      busNode,
      buffer,
      source,
      gain,
      occlusionGain,
      occlusionFilter: null,
      output,
      spatialNode,
      panNode,
      widthProcessor,
      voiceId,
      voiceGroup: options.voiceGroup ?? null,
      npcId: options.npcId ?? null,
      sceneId: options.sceneId ?? null,
      state: "playing",
      startedAt: this.context.currentTime,
      loop: source.loop,
      duckRelease: null,
      onEnded: options.onEnded,
      stopTimer: null
    };

    this.tracks.set(id, track);

    if (options.duckOthers) {
      track.duckRelease = this.ducking.duck(
        id,
        typeof options.duckOthers === "object"
          ? options.duckOthers
          : {}
      );
    }

    source.onended = () => {
      this.#finalize(id, track, "ended");
    };

    const startAt =
      this.context.currentTime +
      Math.max(0, Number(options.delay) || 0);

    const fadeIn = Math.max(
      0,
      Number(options.fadeIn ?? 0.08)
    );

    gain.gain.setValueAtTime(
      0,
      this.context.currentTime
    );

    gain.gain.setValueAtTime(0, startAt);

    gain.gain.linearRampToValueAtTime(
      clamp(options.volume ?? 1),
      startAt + fadeIn
    );

    try {
      source.start(
        startAt,
        Math.max(0, Number(options.offset) || 0)
      );
    } catch (error) {
      this.#finalize(id, track, "start-error");
      throw error;
    }

    this.events.emit("track:started", {
      id,
      bus: busName,
      sceneId: track.sceneId
    });

    return track;
  }

  cancelPending(id) {
    const pending = this.pending.get(id);

    if (!pending) return false;

    pending.controller.abort();
    this.pending.delete(id);

    return true;
  }

  stop(id, fade = 0.1, reason = "stopped") {
    this.cancelPending(id);

    const track = this.tracks.get(id);

    if (!track) return false;

    if (track.stopTimer) {
      clearTimeout(track.stopTimer);
    }

    track.state = "stopping";

    const seconds = Math.max(
      0,
      Number(fade) || 0
    );

    ramp(
      track.gain.gain,
      0,
      this.context,
      seconds
    );

    try {
      track.source.stop(
        this.context.currentTime + seconds + 0.015
      );
    } catch {
      this.#finalize(id, track, reason);
    }

    if (seconds === 0) {
      this.#finalize(id, track, reason);
    }

    return true;
  }

  #finalize(id, track, reason) {
    if (this.tracks.get(id) !== track) return;

    this.tracks.delete(id);
    track.state = "ended";

    try {
      track.source.onended = null;
    } catch {}

    disconnect(track.source);
    disconnect(track.gain);
    disconnect(track.occlusionGain);
    disconnect(track.occlusionFilter);
    disconnect(track.output);
    disconnect(track.spatialNode);
    disconnect(track.panNode);

    track.widthProcessor?.disconnect();

    this.limiter.release(track.voiceId);
    track.duckRelease?.();

    this.events.emit("track:ended", {
      id,
      reason,
      sceneId: track.sceneId
    });

    try {
      track.onEnded?.({ id, reason });
    } catch (error) {
      this.events.emit("audio:error", {
        error,
        id
      });
    }
  }

  stopAll(fade = 0, reason = "stop-all") {
    for (const id of [...this.pending.keys()]) {
      this.cancelPending(id);
    }

    for (const id of [...this.tracks.keys()]) {
      this.stop(id, fade, reason);
    }
  }

  stopScene(
    sceneId,
    fade = 0.1,
    reason = "scene-stop"
  ) {
    for (const track of this.tracks.values()) {
      if (track.sceneId === sceneId) {
        this.stop(track.id, fade, reason);
      }
    }
  }

  get(id) {
    return this.tracks.get(id) || null;
  }

  getAll() {
    return [...this.tracks.values()];
  }

  setVolume(id, value, seconds = 0.05) {
    const track = this.get(id);

    if (!track) return false;

    ramp(
      track.gain.gain,
      clamp(value),
      this.context,
      seconds
    );

    return true;
  }

  dispose(reason = "dispose") {
    this.stopAll(0, reason);
    this.pending.clear();
  }
}
