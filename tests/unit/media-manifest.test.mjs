
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  createMediaRegistry
} from "../../src/engines/media/media-registry.js";

const manifestUrl = new URL(
  "../../content/shared/media-manifest.json",
  import.meta.url
);

const manifest = JSON.parse(
  readFileSync(manifestUrl, "utf8")
);

test("media manifest loads successfully", () => {
  const registry = createMediaRegistry(manifest);

  assert.equal(registry.schemaVersion, 2);
  assert.equal(registry.getSlots().length, 5);
  assert.equal(registry.getAssets().length, 6);
  assert.equal(registry.getPlacements().length, 10);
});

test("all slots accept every media type", () => {
  const registry = createMediaRegistry(manifest);

  for (const slot of registry.getSlots()) {
    assert.deepEqual(slot.accepts, ["*"]);
  }
});

test("gallery slot keeps stack composition", () => {
  const registry = createMediaRegistry(manifest);

  const gallery = registry.getSlot("gallery.main");

  assert.ok(gallery);
  assert.equal(gallery.composition, "stack");
});

test("all placement behavior modes are supported", () => {
  const registry = createMediaRegistry(manifest);

  const supportedModes = new Set([
    "overlay",
    "parallel",
    "sequence",
    "replace",
    "independent"
  ]);

  for (const placement of registry.getPlacements()) {
    assert.ok(
      supportedModes.has(placement.behavior.mode),
      `Unsupported behavior mode in ${placement.id}`
    );
  }
});

test("all placement references are valid", () => {
  const registry = createMediaRegistry(manifest);

  for (const placement of registry.getPlacements()) {
    const asset = registry.getAsset(placement.assetId);
    const slot = registry.getSlot(placement.slotId);

    assert.ok(asset, `Missing asset: ${placement.assetId}`);
    assert.ok(slot, `Missing slot: ${placement.slotId}`);

    assert.ok(
      slot.accepts.includes("*") ||
      slot.accepts.includes(asset.type),
      `Slot ${slot.id} does not accept ${asset.type}`
    );
  }
});

test("all assets contain variants and sources", () => {
  const registry = createMediaRegistry(manifest);

  for (const asset of registry.getAssets()) {
    assert.ok(
      asset.variants.length > 0,
      `Asset ${asset.id} has no variants`
    );

    for (const variant of asset.variants) {
      assert.ok(
        variant.sources.length > 0,
        `Variant ${variant.id} has no sources`
      );
    }
  }
});

test("media sources are uniquely identified inside each variant", () => {
  const registry = createMediaRegistry(manifest);

  for (const asset of registry.getAssets()) {
    for (const variant of asset.variants) {
      const ids = variant.sources.map(source => source.id);

      assert.equal(
        new Set(ids).size,
        ids.length,
        `Duplicate source IDs in ${asset.id}/${variant.id}`
      );
    }
  }
});

test("registry returns frozen media data", () => {
  const registry = createMediaRegistry(manifest);

  const asset = registry.getAsset("home-hero-image");

  assert.ok(asset);
  assert.ok(Object.isFrozen(asset));
  assert.ok(Object.isFrozen(asset.variants));
  assert.ok(Object.isFrozen(asset.variants[0]));
  assert.ok(Object.isFrozen(asset.variants[0].sources));
});

test("invalid reload does not replace the active registry", () => {
  const registry = createMediaRegistry(manifest);

  const originalAsset = registry.getAsset("home-hero-image");

  assert.throws(() => {
    registry.load({
      schemaVersion: 2,
      slots: [],
      assets: [],
      placements: [
        {
          id: "invalid-placement",
          assetId: "missing-asset",
          slotId: "missing-slot"
        }
      ]
    });
  });

  assert.strictEqual(
    registry.getAsset("home-hero-image"),
    originalAsset
  );

  assert.equal(registry.getAssets().length, 6);
  assert.equal(registry.getPlacements().length, 10);
});

test("registry reports no manifest warnings", () => {
  const registry = createMediaRegistry(manifest);

  assert.deepEqual(registry.getWarnings(), []);
});
