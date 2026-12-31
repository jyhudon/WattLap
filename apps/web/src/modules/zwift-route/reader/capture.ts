/** Takes about one picture a second from the window the rider shares. */
import type { Pixels } from "./read-text";

/** Chrome's stream of video frames. It keeps running when Zwift covers this page. */
declare class MediaStreamTrackProcessor {
  constructor(init: { track: MediaStreamTrack; maxBufferSize?: number });
  readable: ReadableStream<VideoFrame>;
}

export const canCapture = () => "MediaStreamTrackProcessor" in globalThis && !!navigator.mediaDevices?.getDisplayMedia;

export class Capture {
  onPicture: (picture: Pixels) => void = () => {};
  onEnd: () => void = () => {};
  private stream?: MediaStream;
  private canvas = new OffscreenCanvas(1, 1);
  private ctx = this.canvas.getContext("2d", { willReadFrequently: true })!;

  /** Opens Chrome's own window chooser */
  async start(): Promise<void> {
    this.stream = await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: "window", frameRate: { ideal: 4, max: 5 }, width: { max: 3840 }, height: { max: 2400 } },
      audio: false,
    });
    const track = this.stream.getVideoTracks()[0]!;
    track.contentHint = "detail";
    void this.run(track);
  }

  stop(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = undefined;
  }

  private async run(track: MediaStreamTrack): Promise<void> {
    const reader = new MediaStreamTrackProcessor({ track, maxBufferSize: 1 }).readable.getReader();
    let last = 0;
    for (;;) {
      const { value: frame, done } = await reader.read();
      if (done || !frame) break;
      const now = performance.now();
      if (now - last < 900) {
        frame.close();
        continue;
      }
      last = now;
      const [w, h] = [frame.displayWidth, frame.displayHeight];
      if (this.canvas.width !== w || this.canvas.height !== h) [this.canvas.width, this.canvas.height] = [w, h];
      this.ctx.drawImage(frame, 0, 0, w, h);
      frame.close();
      try {
        this.onPicture(this.ctx.getImageData(0, 0, w, h));
      } catch (e) {
        // One bad picture must not end the ride
        console.error(e);
      }
    }
    this.onEnd();
  }
}
