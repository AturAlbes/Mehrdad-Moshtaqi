

import { clamp, vec3, ramp } from "../core/utils.js";

export class SpatialAudioManager {
  constructor(context, trackManager) {
    this.context = context;
    this.tracks = trackManager;
  }

  setListener({
    position = { x: 0, y: 0, z: 0 },
    forward = { x: 0, y: 0, z: -1 },
    up = { x: 0, y: 1, z: 0 },
    rampSeconds = 0.05
  } = {}) {
    const listener = this.context.listener;

    const p = vec3(position);
    const f = vec3(forward);
    const u = vec3(up);

    if (listener.positionX) {
      for (const [axis, value] of Object.entries(p)) {
        ramp(
          listener[`position${axis.toUpperCase()}`],
          value,
          this.context,
          rampSeconds
        );
      }

      for (const [axis, value] of Object.entries(f)) {
        ramp(
          listener[`forward${axis.toUpperCase()}`],
          value,
          this.context,
          rampSeconds
        );
      }

      for (const [axis, value] of Object.entries(u)) {
        ramp(
          listener[`up${axis.toUpperCase()}`],
          value,
          this.context,
          rampSeconds
        );
      }
    } else {
      listener.setPosition?.(p.x, p.y, p.z);

      listener.setOrientation?.(
        f.x, f.y, f.z,
        u.x, u.y, u.z
      );
    }
  }

  setSourcePosition(id, position, seconds = 0.05) {
    const track = this.tracks.get(id);
    const node = track?.spatialNode;

    if (!node) return false;

    const p = vec3(position);

    if (node.positionX) {
      for (const [axis, value] of Object.entries(p)) {
        ramp(
          node[`position${axis.toUpperCase()}`],
          value,
          this.context,
          seconds
        );
      }
    } else {
      node.setPosition?.(p.x, p.y, p.z);
    }

    return true;
  }

  setSourceOrientation(id, orientation, seconds = 0.05) {
    const node = this.tracks.get(id)?.spatialNode;

    if (!node) return false;

    const p = vec3(orientation);

    if (node.orientationX) {
      for (const [axis, value] of Object.entries(p)) {
        ramp(
          node[`orientation${axis.toUpperCase()}`],
          value,
          this.context,
          seconds
        );
      }
    } else {
      node.setOrientation?.(p.x, p.y, p.z);
    }

    return true;
  }

  setStereoPan(id, value, seconds = 0.05) {
    const pan = this.tracks.get(id)?.panNode?.pan;

    if (!pan) return false;

    ramp(
      pan,
      clamp(value, -1, 1),
      this.context,
      seconds
    );

    return true;
  }

  setOcclusion(id, amount, {
    cutoff = 18000,
    minCutoff = 700,
    gainReduction = 0.55
  } = {}) {
    const track = this.tracks.get(id);

    if (!track) return false;

    const value = clamp(amount);

    if (!track.occlusionFilter) {
      const filter = this.context.createBiquadFilter();

      filter.type = "lowpass";

      // Filter sits before the output, so reverb hears the muffled sound too.
      const tail = track.spatialNode || track.panNode || track.occlusionGain;
      try {
        tail.disconnect(track.output);
      } catch {}

      tail.connect(filter);
      filter.connect(track.output);

      track.occlusionFilter = filter;
    }

    const filter = track.occlusionFilter;

    filter.frequency.setTargetAtTime(
      clamp(
        cutoff - value * (cutoff - minCutoff),
        20,
        20000
      ),
      this.context.currentTime,
      0.08
    );

    track.occlusionGain.gain.setTargetAtTime(
      clamp(1 - value * gainReduction),
      this.context.currentTime,
      0.08
    );

    return true;
  }

  animateSource(id, {
    to,
    duration = 1
  } = {}) {
    return this.setSourcePosition(
      id,
      to,
      Math.max(0.01, duration)
    );
  }
}
