
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = process.cwd();
const PORT = 4178;

const pixelSvg = `
<svg xmlns="http://www.w3.org/2000/svg"
     width="2" height="2" viewBox="0 0 2 2">
  <rect width="2" height="2" fill="#222222"/>
</svg>`;

const mimeTypes = {
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".svg": "image/svg+xml"
};

let server;
let browser;
let baseUrl;

test("Media Engine browser integration", async () => {
  server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");

      if (url.pathname === "/__test_page__") {
        res.writeHead(200, {
          "content-type": "text/html; charset=utf-8"
        });
        res.end("<!doctype html><html><body></body></html>");
        return;
      }

      if (url.pathname === "/__fixtures__/pixel.svg") {
        res.writeHead(200, {
          "content-type": "image/svg+xml",
          "cache-control": "no-store"
        });
        res.end(pixelSvg);
        return;
      }

      const decodedPath = decodeURIComponent(url.pathname);
      const filePath = path.resolve(
        ROOT,
        `.${decodedPath}`
      );

      if (
        filePath !== ROOT &&
        !filePath.startsWith(ROOT + path.sep)
      ) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }

      const data = await fs.readFile(filePath);
      const extension = path.extname(filePath).toLowerCase();

      res.writeHead(200, {
        "content-type":
          mimeTypes[extension] || "application/octet-stream",
        "cache-control": "no-store"
      });

      res.end(data);
    } catch {
      res.writeHead(404);
      res.end("Not found");
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(PORT, "127.0.0.1", resolve);
  });

  baseUrl = `http://127.0.0.1:${PORT}`;

  browser = await chromium.launch({
    headless: true
  });

  try {
    const page = await browser.newPage();

    await page.goto(`${baseUrl}/__test_page__`);

    const result = await page.evaluate(async () => {
      const {
        MediaSourceHelper
      } = await import(
        "/src/engines/media/media-source.js"
      );

      const {
        MediaDetector
      } = await import(
        "/src/engines/media/media-detector.js"
      );

      const helper = new MediaSourceHelper({
        baseUrl: location.href
      });

      const detector = new MediaDetector();

      try {
        // 1. Create and decode a real browser image.
        const image = helper.createImage(
          "/__fixtures__/pixel.svg",
          {
            alt: "Browser test image",
            loading: "eager",
            decoding: "async"
          }
        );

        document.body.appendChild(image);

        await image.decode();

        const imageResult = {
          tagName: image.tagName,
          width: image.naturalWidth,
          height: image.naturalHeight,
          alt: image.alt,
          loading: image.loading,
          decoded: image.complete
        };

        // 2. Create real audio and video elements.
        const audio = helper.createAudio(
          "/__fixtures__/silent.wav",
          {
            preload: "none"
          }
        );

        const video = helper.createVideo(
          "/__fixtures__/empty.webm",
          {
            preload: "none",
            controls: true
          }
        );

        // 3. Check source MIME handling.
        const audioSource = helper.createSourceElement({
          src: "/__fixtures__/silent.wav",
          type: "audio",
          mimeType: "audio/mpeg"
        });

        const videoSource = helper.createSourceElement({
          src: "/__fixtures__/empty.webm",
          type: "video",
          mimeType: "video/webm"
        });

        // 4. Create a real picture element.
        const pictureResult = helper.createPicture(
          [
            {
              src: "/__fixtures__/pixel.svg",
              mimeType: "image/svg+xml"
            }
          ],
          "/__fixtures__/pixel.svg",
          {
            alt: "Picture test",
            loading: "eager"
          }
        );

        document.body.appendChild(pictureResult.picture);

        await pictureResult.image.decode();

        // 5. Ask the browser about actual media support.
        const audioSupport = detector.canPlaySource({
          src: "/__fixtures__/silent.wav",
          type: "audio",
          mimeType: "audio/wav"
        });

        const videoSupport = detector.canPlaySource({
          src: "/__fixtures__/empty.webm",
          type: "video",
          mimeType: "video/webm"
        });

        return {
          image: imageResult,
          audio: {
            tagName: audio.tagName,
            autoplay: audio.autoplay,
            preload: audio.preload
          },
          video: {
            tagName: video.tagName,
            autoplay: video.autoplay,
            preload: video.preload,
            playsInline: video.playsInline
          },
          sourceMime: {
            audio: audioSource.type,
            video: videoSource.type
          },
          picture: {
            tagName: pictureResult.picture.tagName,
            sourceCount:
              pictureResult.picture.querySelectorAll("source").length,
            imageDecoded:
              pictureResult.image.complete
          },
          support: {
            audio: audioSupport,
            video: videoSupport
          }
        };
      } finally {
        detector.destroy();
        helper.destroy();
      }
    });

    assert.equal(result.image.tagName, "IMG");
    assert.equal(result.image.width, 2);
    assert.equal(result.image.height, 2);
    assert.equal(result.image.alt, "Browser test image");
    assert.equal(result.image.decoded, true);

    assert.equal(result.audio.tagName, "AUDIO");
    assert.equal(result.audio.autoplay, false);
    assert.equal(result.audio.preload, "none");

    assert.equal(result.video.tagName, "VIDEO");
    assert.equal(result.video.autoplay, false);
    assert.equal(result.video.preload, "none");
    assert.equal(result.video.playsInline, true);

    assert.equal(result.sourceMime.audio, "audio/mpeg");
    assert.equal(result.sourceMime.video, "video/webm");

    assert.equal(result.picture.tagName, "PICTURE");
    assert.equal(result.picture.sourceCount, 1);
    assert.equal(result.picture.imageDecoded, true);

    assert.ok(
      result.support.audio === true ||
      result.support.audio === false ||
      result.support.audio === null
    );

    assert.ok(
      result.support.video === true ||
      result.support.video === false ||
      result.support.video === null
    );

    console.log(
      "Browser media test results:",
      JSON.stringify(result, null, 2)
    );
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
