

export class SceneAudioManager {
  constructor(engine) {
    this.engine = engine;

    this.current = {
      sceneId: null,
      groupId: null
    };

    this.generation = 0;
  }

  async transition({
    sceneId,
    groupId = sceneId,
    fadeOut = 0.5,
    stopPrevious = true
  } = {}) {
    if (
      typeof sceneId !== "string" ||
      !sceneId.trim()
    ) {
      throw new TypeError(
        "sceneId is required."
      );
    }

    const generation = ++this.generation;
    const previous = { ...this.current };

    this.engine.events.emit(
      "scene:transition-start",
      {
        previous,
        sceneId,
        groupId
      }
    );

    if (stopPrevious && previous.sceneId) {
      this.engine.trackManager.stopScene(
        previous.sceneId,
        fadeOut,
        "scene-transition"
      );
    }

    this.current = {
      sceneId,
      groupId
    };

    if (fadeOut > 0) {
      await new Promise(resolve => {
        setTimeout(resolve, fadeOut * 1000);
      });
    }

    if (generation !== this.generation) {
      return false;
    }

    this.engine.events.emit(
      "scene:transition-end",
      { ...this.current }
    );

    return true;
  }

  reset() {
    this.generation++;

    this.current = {
      sceneId: null,
      groupId: null
    };
  }
}
