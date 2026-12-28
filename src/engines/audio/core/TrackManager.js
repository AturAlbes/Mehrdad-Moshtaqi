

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
    canPlay = () => true,
    getScene = () => null
  }) {
    Object.assign(this, {
      context,
      mixer,
      cache,
      ducking,
      limiter,
      events,
      canPlay,
      getScene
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

    // The old sound keeps playing until the new one is ready.
    this.cancelPending(id);
    const sceneId = options.sceneId === undefined ? this.getScene() : options.sceneId;
    options = { ...options, id, sceneId };

    // Before the first tap the browser is silent: drop one-shots so they never pile up.
    if (!options.loop && this.context.state !== "running") return null;

    const controller = new AbortController();

    const token = {
      controller,
      sceneId
    };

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
      if (this.pending.get(id) === token) {
        this.pending.delete(id);
      }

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

    const busNode = this.mixer.getBus(busName);

    let source = null;
    let gain = null;
    let occlusionGain = null;
    let output = null;
    let spatialNode = null;
    let panNode = null;
    let widthProcessor = null;
    let voiceId = null;
    let track = null;

    const old = this.tracks.get(id);
    if (old) this.#retire(old, options.replaceFade ?? 0.05);
    const key = `${id}#${++this.serial}`;

    const cleanupNodes = () => {
      disconnect(source);
      disconnect(gain);
      disconnect(occlusionGain);
      disconnect(output);
      disconnect(spatialNode);
      disconnect(panNode);

      widthProcessor?.disconnect();
    };

    try {
      source = this.context.createBufferSource();
      gain = this.context.createGain();
      occlusionGain = this.context.createGain();
      output = this.context.createGain();

      source.buffer = buffer;
      source.loop = Boolean(options.loop);

      source.playbackRate.value = clamp(
        options.playbackRate ?? 1,
        0.25,
        4
      );

      gain.gain.value = 0;
      occlusionGain.gain.value = 1;

      let tail = occlusionGain;

      gain.connect(occlusionGain);

      if (options.panning?.mode === "3d") {
        spatialNode = this.context.createPanner();

        const p = options.panning;

        spatialNode.panningModel =
          p.panningModel === "equalpower"
            ? "equalpower"
            : "HRTF";

        spatialNode.distanceModel = [
          "linear",
          "inverse",
          "exponential"
        ].includes(p.distanceModel)
          ? p.distanceModel
          : "inverse";

        spatialNode.refDistance = Math.max(
          0.001,
          Number(p.refDistance ?? 1)
        );

        spatialNode.maxDistance = Math.max(
          spatialNode.refDistance,
          Number(p.maxDistance ?? 100)
        );

        spatialNode.rolloffFactor = Math.max(
          0,
          Number(p.rolloffFactor ?? 1)
        );

        const position = p.position || {};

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

      if (options.stereoWidth != null && buffer.numberOfChannels >= 2) {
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

      voiceId = this.limiter.acquire({
        id: key,
        priority: options.priority ?? 0,
        interruptible: options.interruptible !== false,

        onSteal: () => {
          if (this.tracks.get(id) === track) this.stop(id, 0, "voice-stolen");
        }
      });

      if (!voiceId) {
        throw new Error(
          "Maximum simultaneous audio voices reached."
        );
      }

      track = {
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
        key,

        onEnded: options.onEnded,
        stopReason: "ended"
      };

      this.tracks.set(id, track);

      if (options.duckOthers) {
        track.duckRelease = this.ducking.duck(
          key,
          typeof options.duckOthers === "object"
            ? options.duckOthers
            : {}
        );
      }

      source.onended = () => {
        this.#finalize(id, track, track.stopReason);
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

      source.start(
        startAt,
        Math.max(0, Number(options.offset) || 0)
      );

      this.events.emit("track:started", {
        id,
        bus: busName,
        sceneId: track.sceneId
      });

      return track;

    } catch (error) {
      if (track) {
        this.#finalize(id, track, "start-error");
      } else {
        if (voiceId) {
          this.limiter.release(voiceId);
        }

        cleanupNodes();
      }

      throw error;
    }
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

    if (track.state === "stopping" && Number(fade) > 0) {
      return true;
    }

    track.state = "stopping";
    track.stopReason = reason;

    const seconds = Math.max(
      0,
      Number(fade) || 0
    );

    if (
      seconds === 0 ||
      this.context.state !== "running"
    ) {
      try {
        track.source.stop();
      } catch {}

      this.#finalize(id, track, reason);

      return true;
    }

    ramp(
      track.gain.gain,
      0,
      this.context,
      seconds
    );

    try {
      track.source.stop(
        this.context.currentTime + seconds + 0.02
      );
    } catch {
      this.#finalize(id, track, reason);
    }

    return true;
  }

  // Releases a replaced track at once while its audio fades out on its own.
  #retire(track, fade) {
    const source = track.source;
    const seconds = this.context.state === "running" ? Math.max(0, Number(fade) || 0) : 0;
    const nodes = [source, track.gain, track.occlusionGain, track.occlusionFilter,
      track.output, track.spatialNode, track.panNode, track.widthProcessor];

    this.#finalize(track.id, track, "replaced", false);
    ramp(track.gain.gain, 0, this.context, seconds);
    const cleanup = () => nodes.forEach(node => { try { node?.disconnect(); } catch {} });
    source.onended = cleanup;
    try { source.stop(this.context.currentTime + seconds + 0.02); } catch { cleanup(); }
  }

  #finalize(id, track, reason, release = true) {
    if (this.tracks.get(id) !== track) return;

    this.tracks.delete(id);
    track.state = "ended";

    try {
      track.source.onended = null;
    } catch {}

    if (release) {
      disconnect(track.source);
      disconnect(track.gain);
      disconnect(track.occlusionGain);
      disconnect(track.occlusionFilter);
      disconnect(track.output);
      disconnect(track.spatialNode);
      disconnect(track.panNode);

      track.widthProcessor?.disconnect();
    }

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
    for (const [id, token] of this.pending) {
      if (token.sceneId === sceneId) {
        this.cancelPending(id);
      }
    }

    const ids = [];

    for (const track of this.tracks.values()) {
      if (track.sceneId === sceneId) {
        ids.push(track.id);
      }
    }

    for (const id of ids) {
      this.stop(id, fade, reason);
    }

    return ids.length;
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
    this.limiter.clear?.();
  }
}
