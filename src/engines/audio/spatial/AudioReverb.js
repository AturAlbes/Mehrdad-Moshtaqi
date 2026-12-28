import { clamp, ramp } from "../core/utils.js";

// One reverb per bus, so echo obeys that bus's volume and ducking.
export class AudioReverb {
  constructor(context, mixer) {
    this.context = context;
    this.mixer = mixer;
    this.impulse = null;
    this.wetLevel = 0;
    this.units = new Map();
    this.sends = new Map();
  }

  setImpulseResponse(buffer) {
    if (buffer !== null && !(typeof AudioBuffer !== "undefined" && buffer instanceof AudioBuffer)) {
      throw new TypeError("Expected an AudioBuffer or null.");
    }
    this.impulse = buffer;
    for (const unit of this.units.values()) unit.convolver.buffer = buffer;
  }

  setWet(value, seconds = 0.08) {
    this.wetLevel = clamp(value);
    for (const unit of this.units.values()) ramp(unit.wet.gain, this.wetLevel, this.context, seconds);
  }

  #unit(bus) {
    let unit = this.units.get(bus);
    if (!unit) {
      unit = { convolver: this.context.createConvolver(), wet: this.context.createGain() };
      unit.convolver.buffer = this.impulse;
      unit.wet.gain.value = this.wetLevel;
      unit.convolver.connect(unit.wet);
      unit.wet.connect(this.mixer.getBus(bus));
      this.units.set(bus, unit);
    }
    return unit;
  }

  attach(track, amount = 0.2) {
    if (!track?.output || !this.impulse) return false;
    this.detach(track.id);
    const send = this.context.createGain();
    send.gain.value = clamp(amount);
    track.output.connect(send);
    send.connect(this.#unit(track.bus).convolver);
    this.sends.set(track.id, { send, track });
    return true;
  }

  setAmount(id, value) {
    const item = this.sends.get(id);
    if (!item) return false;
    ramp(item.send.gain, clamp(value), this.context, 0.05);
    return true;
  }

  detach(id) {
    const item = this.sends.get(id);
    if (!item) return;
    try { item.track.output.disconnect(item.send); } catch {}
    try { item.send.disconnect(); } catch {}
    this.sends.delete(id);
  }

  clear() {
    for (const id of [...this.sends.keys()]) this.detach(id);
    this.setWet(0, 0);
  }

  dispose() {
    this.clear();
    for (const unit of this.units.values()) {
      try { unit.convolver.disconnect(); unit.wet.disconnect(); } catch {}
    }
    this.units.clear();
  }
}
