
/*
 * Mehrdad Moshtaqi Website
 * Video Component
 * Version: 1.0.0
 *
 * Wraps the video element returned by Video Engine in a container
 * and attaches optional custom controls.
 * Video playback logic belongs to Video Engine.
 *
 * Features:
 * - Wraps the video element in a container element.
 * - Applies optional class names.
 * - Exposes video element for Video Engine controls.
 * - No playback logic, no state management, no loading.
 */

export function createVideoElement(prepared, options) {
  if (!prepared || typeof prepared !== "object") {
    return null;
  }

  if (!prepared.videoElement) {
    return null;
  }

  const opts = options && typeof options === "object" ? options : {};

  const container = document.createElement("div");
  container.className = `video-component${opts.className ? " " + opts.className : ""}`;

  container.appendChild(prepared.videoElement);

  return container;
}
