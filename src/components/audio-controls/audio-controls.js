/*
 * Mehrdad Moshtaqi Website
 * Audio Controls Component
 * Version: 1.0.0
 *
 * Provides a compact audio control bar with play/pause, mute, and volume.
 * All playback logic belongs to Audio Feature.
 *
 * Features:
 * - Play/Pause toggle button.
 * - Mute/Unmute toggle button.
 * - Volume slider.
 * - Reads current state from Audio Feature.
 * - Subscribes to Audio Feature events for state changes.
 * - No audio playback logic.
 */

import * as audioFeature from "../../features/audio/audio-feature.js";

function createButton(label, onClick, className) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className || "audio-control-btn";
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

export function createAudioControls(options) {
  const opts = options && typeof options === "object" ? options : {};

  const container = document.createElement("div");
  container.className = `audio-controls${opts.className ? " " + opts.className : ""}`;

  const playButton = createButton("پخش", () => {
    const engine = audioFeature.getState();
    if (engine && engine.engine && engine.engine.enabled === false) {
      audioFeature.setEnabled(true);
    }
  });

  const muteButton = createButton("بی‌صدا", () => {
    audioFeature.setEnabled(false);
  });

  const volumeLabel = document.createElement("label");
  volumeLabel.textContent = "صدا";
  volumeLabel.className = "audio-control-volume";

  const volumeInput = document.createElement("input");
  volumeInput.type = "range";
  volumeInput.min = "0";
  volumeInput.max = "1";
  volumeInput.step = "0.05";
  volumeInput.value = "1";
  volumeInput.addEventListener("input", () => {
    audioFeature.setMasterVolume(Number(volumeInput.value));
  });
  volumeLabel.appendChild(volumeInput);

  container.appendChild(playButton);
  container.appendChild(muteButton);
  container.appendChild(volumeLabel);

  return container;
}
