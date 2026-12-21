

import test from "node:test";
import assert from "node:assert/strict";

import {
  MediaRegistry
} from "../../src/engines/media/media-registry.js";

import {
  MediaDetector
} from "../../src/engines/media/media-detector.js";

import {
  MediaSelector
} from "../../src/engines/media/media-selector.js";

import {
  MediaSourceHelper
} from "../../src/engines/media/media-source.js";

/*
 * Test fixtures
 */

function makeAsset(id, type, sources, conditions = {}) {
  return {
    id,
    type,
    variants: [
      {
        id: `${id}-variant`,
        conditions,
        sources
      }
    ]
  };
}

function makeSource(id, src, type, mimeType, priority = 0) {
  return {
    id,
    src,
    type,
    mimeType,
    priority
  };
}

function makeManifest() {
  return {
    schemaVersion: 2,

    slots: [
      {
        id: "home.hero",
        accepts: ["*"],
        composition: "free"
      },
      {
        id: "home.footer",
        accepts: ["*"],
        composition: "free"
      }
    ],

    assets: [
      makeAsset("hero-image", "image", [
        makeSource(
          "hero-avif",
          "/media/hero.avif",
          "image",
          "image/avif",
          100
        ),
        makeSource(
          "hero-webp",
          "/media/hero.webp",
          "image",
          "image/webp",
          80
        ),
        makeSource(
          "hero-jpeg",
          "/media/hero.jpg",
          "image",
          "image/jpeg",
          50
        )
      ]),

      makeAsset("hero-video", "video", [
        makeSource(
          "hero-video-webm",
          "/media/hero.webm",
          "video",
          'video/webm; codecs="vp9"',
          100
        ),
        makeSource(
          "hero-video-mp4",
          "/media/hero.mp4",
          "video",
          'video/mp4; codecs="avc1.42E01E"',
          50
        )
      ]),

      makeAsset("hero-music", "audio", [
        makeSource(
          "hero-music-opus",
          "/media/music.opus",
          "audio",
          'audio/ogg; codecs="opus"',
          100
        ),
        makeSource(
          "hero-music-mp3",
          "/media/music.mp3",
          "audio",
          "audio/mpeg",
          50
        )
      ]),

      makeAsset("hero-ambience", "audio", [
        makeSource(
          "hero-ambience-ogg",
          "/media/ambience.ogg",
          "audio",
          "audio/ogg",
          100
        )
      ])
    ],

    placements: [
      {
        id: "place-image",
        assetId: "hero-image",
        slotId: "home.hero",
        order: 1
      },
      {
        id: "place-video",
        assetId: "hero-video",
        slotId: "home.hero",
        order: 2
      },
      {
        id: "place-music",
        assetId: "hero-music",
        slotId: "home.hero",
        order: 3
      },
      {
        id: "place-ambience",
        assetId: "hero-ambience",
        slotId: "home.hero",
        order: 4
      },
      {
        id: "reuse-image",
        assetId: "hero-image",
        slotId: "home.footer",
        order: 1
      }
    ]
  };
}

/*
 * Registry tests
 */

test("01 - registry loads a valid manifest", () => {
  const registry = new MediaRegistry(makeManifest());

  assert.equal(registry.getAssets().length, 4);
  assert.equal(registry.getSlots().length, 2);
  assert.equal(registry.getPlacements().length, 5);
});

test("02 - one slot accepts different media types", () => {
  const registry = new MediaRegistry(makeManifest());

  const placements =
    registry.getPlacementsForSlot("home.hero");

  assert.equal(placements.length, 4);

  const types = placements.map(placement =>
    registry.getAsset(placement.assetId).type
  );

  assert.deepEqual(
    new Set(types),
    new Set(["image", "video", "audio"])
  );
});

test("03 - an asset can be reused in multiple slots", () => {
  const registry = new MediaRegistry(makeManifest());

  const hero = registry.getPlacementsForSlot("home.hero");
  const footer = registry.getPlacementsForSlot("home.footer");

  assert.equal(
    hero.filter(item => item.assetId === "hero-image").length,
    1
  );

  assert.equal(
    footer.filter(item => item.assetId === "hero-image").length,
    1
  );
});

test("04 - invalid manifest does not replace existing registry", () => {
  const registry = new MediaRegistry(makeManifest());

  const previousAssets = registry.getAssets();
  const previousSlots = registry.getSlots();

  assert.throws(() => {
    registry.load({
      schemaVersion: 2,
      slots: [
        { id: "invalid-slot", accepts: ["unknown-type"] }
      ],
      assets: [],
      placements: []
    });
  });

  assert.deepEqual(registry.getAssets(), previousAssets);
  assert.deepEqual(registry.getSlots(), previousSlots);
});

test("05 - duplicate asset IDs are rejected", () => {
  const manifest = makeManifest();

  manifest.assets.push(
    structuredClone(manifest.assets[0])
  );

  assert.throws(() => new MediaRegistry(manifest));
});

test("06 - invalid placement references are rejected", () => {
  const manifest = makeManifest();

  manifest.placements.push({
    id: "broken-placement",
    assetId: "missing-asset",
    slotId: "home.hero"
  });

  assert.throws(() => new MediaRegistry(manifest));
});

/*
 * Selector tests
 */

test("07 - selector returns all assets in a multi-media slot", () => {
  const registry = new MediaRegistry(makeManifest());

  const detector = {
    canPlaySource() {
      return true;
    }
  };

  const selector = new MediaSelector({
    registry,
    detector
  });

  const results = selector.selectBySlot("home.hero");

  assert.equal(results.length, 4);

  assert.deepEqual(
    results.map(item => item.order),
    [1, 2, 3, 4]
  );
});

test("08 - selector chooses a supported fallback source", () => {
  const registry = new MediaRegistry(makeManifest());

  const detector = {
    canPlaySource(source) {
      return source.mimeType === "image/jpeg";
    }
  };

  const selector = new MediaSelector({
    registry,
    detector
  });

  const result = selector.select("hero-image");

  assert.ok(result);
  assert.equal(result.source.mimeType, "image/jpeg");
});

test("09 - selector respects season conditions", () => {
  const manifest = makeManifest();

  manifest.assets.push({
    id: "seasonal-image",
    type: "image",
    variants: [
      {
        id: "spring-version",
        conditions: {
          season: "spring"
        },
        sources: [
          makeSource(
            "spring-source",
            "/media/spring.jpg",
            "image",
            "image/jpeg"
          )
        ]
      },
      {
        id: "autumn-version",
        conditions: {
          season: "autumn"
        },
        sources: [
          makeSource(
            "autumn-source",
            "/media/autumn.jpg",
            "image",
            "image/jpeg"
          )
        ]
      }
    ]
  });

  const registry = new MediaRegistry(manifest);

  const selector = new MediaSelector({
    registry,
    detector: {
      canPlaySource() {
        return true;
      }
    }
  });

  const spring = selector.select("seasonal-image", {
    season: "spring"
  });

  const autumn = selector.select("seasonal-image", {
    season: "autumn"
  });

  assert.equal(spring.source.id, "spring-source");
  assert.equal(autumn.source.id, "autumn-source");
});

test("10 - unknown conditions do not select a mismatched variant", () => {
  const manifest = makeManifest();

  manifest.assets.push({
    id: "night-image",
    type: "image",
    variants: [
      {
        id: "night-only",
        conditions: {
          dayNight: "night"
        },
        sources: [
          makeSource(
            "night-source",
            "/media/night.jpg",
            "image",
            "image/jpeg"
          )
        ]
      }
    ]
  });

  const registry = new MediaRegistry(manifest);

  const selector = new MediaSelector({
    registry,
    detector: {
      canPlaySource() {
        return true;
      }
    }
  });

  const result = selector.select("night-image", {
    dayNight: "unknown"
  });

  assert.equal(result, null);
});

/*
 * Media URL security tests
 */

test("11 - safe relative media URL is resolved", () => {
  const helper = new MediaSourceHelper({
    baseUrl: "https://example.com/"
  });

  assert.equal(
    helper.resolve("/media/photo.jpg"),
    "https://example.com/media/photo.jpg"
  );

  helper.destroy();
});

test("12 - dangerous URL protocols are rejected", () => {
  const helper = new MediaSourceHelper({
    baseUrl: "https://example.com/"
  });

  for (const url of [
    "javascript:alert(1)",
    "data:text/html,test",
    "file:///etc/passwd",
    "vbscript:msgbox(1)"
  ]) {
    assert.throws(() => helper.resolve(url));
  }

  helper.destroy();
});

test("13 - protocol-relative URLs are rejected by default", () => {
  const helper = new MediaSourceHelper({
    baseUrl: "https://example.com/"
  });

  assert.throws(() => {
    helper.resolve("//other.example/file.mp4");
  });

  helper.destroy();
});

test("14 - mixed HTTP content is rejected on HTTPS", () => {
  const helper = new MediaSourceHelper({
    baseUrl: "https://example.com/"
  });

  assert.throws(() => {
    helper.resolve("http://other.example/video.mp4");
  });

  helper.destroy();
});

test("15 - credentials in URLs are rejected", () => {
  const helper = new MediaSourceHelper({
    baseUrl: "https://example.com/"
  });

  assert.throws(() => {
    helper.resolve("https://user:password@example.com/video.mp4");
  });

  helper.destroy();
});

/*
 * MIME and source element tests
 */

test("16 - source element uses MIME type, not media kind", () => {
  const previousDocument = globalThis.document;

  globalThis.document = {
    createElement(tagName) {
      return {
        tagName,
        src: "",
        srcset: "",
        type: "",
        media: "",
        sizes: ""
      };
    }
  };

  try {
    const helper = new MediaSourceHelper({
      baseUrl: "https://example.com/"
    });

    const source = helper.createSourceElement({
      src: "/media/music.mp3",
      type: "audio",
      mimeType: "audio/mpeg"
    });

    assert.equal(source.type, "audio/mpeg");
    assert.equal(source.src, "https://example.com/media/music.mp3");

    helper.destroy();
  } finally {
    if (previousDocument === undefined) {
      delete globalThis.document;
    } else {
      globalThis.document = previousDocument;
    }
  }
});

test("17 - source element preserves video MIME and codecs", () => {
  const previousDocument = globalThis.document;

  globalThis.document = {
    createElement(tagName) {
      return {
        tagName,
        src: "",
        srcset: "",
        type: "",
        media: "",
        sizes: ""
      };
    }
  };

  try {
    const helper = new MediaSourceHelper({
      baseUrl: "https://example.com/"
    });

    const source = helper.createSourceElement({
      src: "/media/video.webm",
      type: "video",
      mimeType: "video/webm",
      codecs: "vp9"
    });

    assert.match(source.type, /^video\/webm/i);
    assert.match(source.type, /vp9/i);

    helper.destroy();
  } finally {
    if (previousDocument === undefined) {
      delete globalThis.document;
    } else {
      globalThis.document = previousDocument;
    }
  }
});

/*
 * Lifecycle tests
 */

test("18 - destroyed source helper rejects future operations", () => {
  const helper = new MediaSourceHelper({
    baseUrl: "https://example.com/"
  });

  helper.destroy();

  assert.throws(() => {
    helper.resolve("/media/photo.jpg");
  });
});

test("19 - source helper starts with no active elements", () => {
  const helper = new MediaSourceHelper({
    baseUrl: "https://example.com/"
  });

  assert.equal(helper.getActiveCount(), 0);

  helper.destroy();
});

/*
 * Detector tests
 */

test("20 - detector identifies image, audio and video formats", () => {
  const detector = new MediaDetector();

  const image = detector.getFormat({
    src: "/media/photo.jpg",
    type: "image",
    mimeType: "image/jpeg"
  });

  const audio = detector.getFormat({
    src: "/media/music.mp3",
    type: "audio",
    mimeType: "audio/mpeg"
  });

  const video = detector.getFormat({
    src: "/media/video.mp4",
    type: "video",
    mimeType: "video/mp4"
  });

  assert.ok(image);
  assert.ok(audio);
  assert.ok(video);

  detector.destroy();
});
