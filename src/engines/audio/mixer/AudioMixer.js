

import { clamp, ramp } from "../core/utils.js";

export class AudioMixer {
  constructor(
    context,
    destination = context.destination,
    {
      masterVolume = 1,
      buses = {}
    } = {}
  ) {
    this.context = context;

    this.master = context.createGain();
    this.master.gain.value = clamp(masterVolume);

    this.buses = new Map();
    this.duckNodes = new Map();

    this.master.connect(destination);

    const defaults = {
      music: 1,
      ambience: 1,
      sfx: 1,
      npc: 1,
      ui: 1,
      ...buses
    };

    for (const [name, volume] of Object.entries(defaults)) {
      this.createBus(name, volume);
    }
  }

  createBus(name, volume = 1) {
    if (this.buses.has(name)) {
      return this.buses.get(name);
    }

    const node = this.context.createGain();
    const duck = this.context.createGain();

    node.gain.value = clamp(volume);
    duck.gain.value = 1;

    node.connect(duck);
    duck.connect(this.master);

    this.buses.set(name, node);
    this.duckNodes.set(name, duck);

    return node;
  }

  getBus(name) {
    return this.buses.get(name) || this.createBus(name);
  }

  getDuckNode(name) {
    this.getBus(name);

    return this.duckNodes.get(name);
  }

  setMasterVolume(value, seconds = 0.05) {
    ramp(
      this.master.gain,
      clamp(value),
      this.context,
      seconds
    );
  }

  setBusVolume(name, value, seconds = 0.05) {
    ramp(
      this.getBus(name).gain,
      clamp(value),
      this.context,
      seconds
    );
  }

  dispose() {
    for (const node of [
      ...this.buses.values(),
      ...this.duckNodes.values()
    ]) {
      try {
        node.disconnect();
      } catch {}
    }

    this.buses.clear();
    this.duckNodes.clear();

    try {
      this.master.disconnect();
    } catch {}
  }
}
