

import { resolveAssetUrl } from "../core/utils.js";

export class AudioBufferCache {
  constructor(context, {
    maxEntries = 24,
    maxBytes = 64 * 1024 * 1024,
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

    if (this.cache.has(url)) {
      const item = this.cache.get(url);

      item.used = Date.now();
      this.hits++;

      return item.buffer;
    }

    this.misses++;

    let task = this.pending.get(url);

    if (!task) {
      const generation = this.generation;

      task = this.#fetchDecode(url, generation);

      this.pending.set(url, task);

      task.finally(() => {
        if (this.pending.get(url) === task) {
          this.pending.delete(url);
        }
      }).catch(() => {});
    }

    if (!signal) {
      return task;
    }

    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(
          new DOMException("Aborted", "AbortError")
        );
        return;
      }

      const cleanup = () => {
        signal.removeEventListener("abort", onAbort);
      };

      const onAbort = () => {
        cleanup();

        reject(
          new DOMException("Aborted", "AbortError")
        );
      };

      signal.addEventListener(
        "abort",
        onAbort,
        { once: true }
      );

      task.then(
        value => {
          cleanup();
          resolve(value);
        },
        error => {
          cleanup();
          reject(error);
        }
      );
    });
  }

  async #fetchDecode(url, generation) {
    if (!this.fetchImpl) {
      throw new Error("fetch is unavailable.");
    }

    const response = await this.fetchImpl(url, {
      credentials: "same-origin"
    });

    if (!response.ok) {
      throw new Error(
        `Audio request failed (${response.status}): ${url}`
      );
    }

    const data = await response.arrayBuffer();

    const buffer = await this.context.decodeAudioData(
      data.slice(0)
    );

    const size =
      buffer.length *
      buffer.numberOfChannels *
      4;

    // Do not repopulate the cache after clear() was called.
    if (
      generation === this.generation &&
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
    this.cache.clear();
    this.bytes = 0;
  }
}
