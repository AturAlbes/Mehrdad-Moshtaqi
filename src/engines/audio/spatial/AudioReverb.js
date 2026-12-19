

import { clamp, ramp } from "../core/utils.js";

export class AudioReverb {
  constructor(context, destination) {
    this.context = context;

    this.convolver = context.createConvolver();
    this.wet = context.createGain();

    this.wet.gain.value = 0;

    this.convolver.connect(this.wet);
    this.wet.connect(destination);

    this.sends = new Map();
  }

  setImpulseResponse(buffer) {
    if (
      buffer !== null &&
      !(
        typeof AudioBuffer !== "undefined" &&
        buffer instanceof AudioBuffer
      )
    ) {
      throw new TypeError(
        "Expected an AudioBuffer or null."
      );
    }

    this.convolver.buffer = buffer;
  }

  setWet(value, seconds = 0.08) {
    ramp(
      this.wet.gain,
      clamp(value),
      this.context,
      seconds
    );
  }

  attach(track, amount = 0.2) {
    if (!track?.output || !this.convolver.buffer) {
      return false;
    }

    this.detach(track.id);

    const send = this.context.createGain();

    send.gain.value = clamp(amount);

    track.output.connect(send);
    send.connect(this.convolver);

    this.sends.set(track.id, {
      send,
      track
    });

    return true;
  }

  setAmount(id, value) {
    const item = this.sends.get(id);

    if (!item) return false;

    ramp(
      item.send.gain,
      clamp(value),
      this.context,
      0.05
    );

    return true;
  }

  detach(id) {
    const item = this.sends.get(id);

    if (!item) return;

    try {
      item.track.output.disconnect(item.send);
      item.send.disconnect();
    } catch {}

    this.sends.delete(id);
  }

  clear() {
    for (const id of [...this.sends.keys()]) {
      this.detach(id);
    }

    this.setWet(0, 0);
  }

  dispose() {
    this.clear();

    try {
      this.convolver.disconnect();
      this.wet.disconnect();
    } catch {}
  }
}
