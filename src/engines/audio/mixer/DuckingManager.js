

import { clamp, ramp } from "../core/utils.js";

export class DuckingManager {
  constructor(mixer) {
    this.mixer = mixer;
    this.active = new Map();
  }

  duck(id, {
    targets = ["music", "ambience"],
    amount = 0.35,
    attack = 0.08,
    release = 0.35
  } = {}) {
    this.release(id, 0);

    const rule = {
      targets: [...new Set(targets)],
      amount: clamp(amount),
      release: Math.max(0.01, Number(release) || 0.35)
    };

    this.active.set(id, rule);

    this.#apply(attack);

    return () => this.release(id);
  }

  release(id, seconds) {
    const rule = this.active.get(id);

    if (!rule) return;

    this.active.delete(id);

    this.#apply(seconds ?? rule.release);
  }

  #apply(seconds = 0.1) {
    const levels = new Map();

    for (const rule of this.active.values()) {
      for (const name of rule.targets) {
        levels.set(
          name,
          Math.min(levels.get(name) ?? 1, rule.amount)
        );
      }
    }

    for (const name of this.mixer.buses.keys()) {
      ramp(
        this.mixer.getDuckNode(name).gain,
        levels.get(name) ?? 1,
        this.mixer.context,
        seconds
      );
    }
  }

  clear() {
    this.active.clear();
    this.#apply(0);
  }
}
