

export class VoiceLimiter {
  constructor({ maxVoices = 32 } = {}) {
    this.maxVoices = Math.max(1, maxVoices | 0);
    this.voices = new Map();
    this.serial = 0;
  }

  acquire({
    id,
    priority = 0,
    interruptible = true,
    onSteal
  } = {}) {
    if (this.voices.size >= this.maxVoices) {
      const candidates = [
        ...this.voices.values()
      ]
        .filter(voice => voice.interruptible)
        .sort(
          (a, b) =>
            a.priority - b.priority ||
            a.order - b.order
        );

      const victim = candidates[0];

      if (!victim || victim.priority > priority) {
        return null;
      }

      this.release(victim.id);

      try {
        victim.onSteal?.();
      } catch {}
    }

    const key = id ?? `voice-${++this.serial}`;

    if (this.voices.has(key)) {
      this.release(key);
    }

    this.voices.set(key, {
      id: key,
      priority: Number(priority) || 0,
      interruptible: Boolean(interruptible),
      onSteal,
      order: ++this.serial
    });

    return key;
  }

  release(id) {
    return this.voices.delete(id);
  }

  getStats() {
    return {
      active: this.voices.size,
      max: this.maxVoices
    };
  }

  clear() {
    this.voices.clear();
  }
}
