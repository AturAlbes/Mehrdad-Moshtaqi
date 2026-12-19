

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
      throw new TypeError("sceneId is required.");
    }

    const generation = ++this.generation;
    const previous = { ...this.current };

    this.engine.events.emit(
      "scene:transition-start",
      { previous, sceneId, groupId }
    );

    let completion = Promise.resolve();

    if (stopPrevious && previous.sceneId) {
      const ids = new Set(
        this.engine.trackManager
          .getAll()
          .filter(track => track.sceneId === previous.sceneId)
          .map(track => track.id)
      );

      if (ids.size > 0) {
        completion = new Promise(resolve => {
          let timer = null;
          let unsubscribe = () => {};
          let finished = false;

          const finish = () => {
            if (finished) return;
            finished = true;

            unsubscribe();

            if (timer !== null) {
              clearTimeout(timer);
            }

            resolve();
          };

          unsubscribe = this.engine.events.on(
            "track:ended",
            ({ id }) => {
              ids.delete(id);

              if (ids.size === 0) {
                finish();
              }
            }
          );

          timer = setTimeout(
            finish,
            Math.max(0, Number(fadeOut) || 0) * 1000 + 1000
          );
        });
      }

      // Always stop pending tracks too, even if no active
      // track existed when the transition began.
      this.engine.trackManager.stopScene(
        previous.sceneId,
        fadeOut,
        "scene-transition"
      );
    }

    this.current = { sceneId, groupId };

    await completion;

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
