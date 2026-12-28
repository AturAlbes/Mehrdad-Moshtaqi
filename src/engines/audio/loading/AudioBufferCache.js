

import { resolveAssetUrl } from "../core/utils.js";

export class AudioBufferCache {
  constructor(context, {
    maxEntries = 24,
    maxBytes = 192 * 1024 * 1024,
    baseUrl = "",
    fetchImpl = globalThis.fetch?.bind(globalThis)
  } = {}) {
    this.context = context;

    this.maxEntries = Math.max(1, maxEntries | 0);
    this.maxBytes = Math.max(1024, maxBytes | 0);

    this.baseUrl = baseUrl;
    this.fetchImpl = fetchImpl;

    this.cache = new Map();
    this.pending = new Map();

    this.bytes = 0;
    this.hits = 0;
    this.misses = 0;
    this.generation = 0;
  }

  async load(src, { signal } = {}) {
    const url = resolveAssetUrl(src, this.baseUrl);

    if (signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }

    const cached = this.cache.get(url);

    if (cached) {
      cached.used = Date.now();
      this.hits++;
      return cached.buffer;
    }

    this.misses++;

    let entry = this.pending.get(url);

    if (!entry) {
      const controller = new AbortController();
      const generation = this.generation;

      entry = {
        controller,
        generation,
        promise: null,
        subscribers: 0
      };

      entry.promise = this.#fetchDecode(
        url,
        generation,
        controller.signal
      ).finally(() => {
        if (this.pending.get(url) === entry) {
          this.pending.delete(url);
        }
      });

      this.pending.set(url, entry);
    }

    // Every caller is counted, including callers without a signal.
    entry.subscribers++;

    return new Promise((resolve, reject) => {
      let settled = false;

      const cleanup = () => {
        if (signal) {
          signal.removeEventListener("abort", onAbort);
        }

        if (settled) return;

        settled = true;

        entry.subscribers = Math.max(
          0,
          entry.subscribers - 1
        );

        if (
          entry.subscribers === 0 &&
          this.pending.get(url) === entry
        ) {
          this.pending.delete(url);
          entry.controller.abort();
        }
      };

      const onAbort = () => {
        cleanup();

        reject(
          new DOMException("Aborted", "AbortError")
        );
      };

      if (signal) {
        signal.addEventListener(
          "abort",
          onAbort,
          { once: true }
        );
      }

      entry.promise.then(
        value => {
          if (settled) return;

          cleanup();
          resolve(value);
        },
        error => {
          if (settled) return;

          cleanup();
          reject(error);
        }
      );
    });
  }

  async #fetchDecode(url, generation, signal) {
    if (!this.fetchImpl) {
      throw new Error("fetch is unavailable.");
    }

    const response = await this.fetchImpl(url, {
      credentials: "same-origin",
      signal
    });

    if (!response.ok) {
      throw new Error(
        `Audio request failed (${response.status}): ${url}`
      );
    }

    const data = await response.arrayBuffer();

    if (signal.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }

    const buffer = await this.context.decodeAudioData(
      data.slice(0)
    );

    const size =
      buffer.length *
      buffer.numberOfChannels *
      4;

    if (
      generation === this.generation &&
      !signal.aborted &&
      size <= this.maxBytes
    ) {
      this.#evict(size);

      this.cache.set(url, {
        buffer,
        size,
        used: Date.now()
      });

      this.bytes += size;
    }

    return buffer;
  }

  #evict(required) {
    while (
      this.cache.size >= this.maxEntries ||
      this.bytes + required > this.maxBytes
    ) {
      let oldest = null;

      for (const [key, item] of this.cache) {
        if (!oldest || item.used < oldest[1].used) {
          oldest = [key, item];
        }
      }

      if (!oldest) break;

      this.cache.delete(oldest[0]);
      this.bytes -= oldest[1].size;
    }
  }

  getStats() {
    return {
      entries: this.cache.size,
      pending: this.pending.size,
      bytes: this.bytes,
      maxBytes: this.maxBytes,
      hits: this.hits,
      misses: this.misses
    };
  }

  clear() {
    this.generation++;

    for (const entry of this.pending.values()) {
      entry.controller.abort();
    }

    this.pending.clear();
    this.cache.clear();
    this.bytes = 0;
  }
}
