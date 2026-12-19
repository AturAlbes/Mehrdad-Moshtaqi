

import { clamp } from "../core/utils.js";

export class StereoWidthProcessor {
  constructor(context, destination, width = 1) {
    this.context = context;

    this.input = context.createChannelSplitter(2);
    this.output = context.createChannelMerger(2);

    this.ll = context.createGain();
    this.lr = context.createGain();
    this.rl = context.createGain();
    this.rr = context.createGain();

    this.input.connect(this.ll, 0);
    this.input.connect(this.lr, 0);
    this.input.connect(this.rl, 1);
    this.input.connect(this.rr, 1);

    this.ll.connect(this.output, 0, 0);
    this.rl.connect(this.output, 0, 0);

    this.lr.connect(this.output, 0, 1);
    this.rr.connect(this.output, 0, 1);

    this.output.connect(destination);

    this.setWidth(width);
  }

  setWidth(width) {
    const value = clamp(width, 0, 2);

    const a = (1 + value) / 2;
    const b = (1 - value) / 2;

    this.ll.gain.value = a;
    this.rr.gain.value = a;

    this.lr.gain.value = b;
    this.rl.gain.value = b;
  }

  disconnect() {
    for (const node of [
      this.input,
      this.output,
      this.ll,
      this.lr,
      this.rl,
      this.rr
    ]) {
      try {
        node.disconnect();
      } catch {}
    }
  }
}
