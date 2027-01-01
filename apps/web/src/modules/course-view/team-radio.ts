/** Speaks story beats over the team radio. */
import { RADIO_CHECK, radioLines, ShoutDeck, type RadioLine, type StoryBeat } from "@wattlap/course-model";
import { loadClips } from "@/lib/course-clips";
import clips from "./radio-clips.json";
import { transmit, type Transmission } from "./radio-sound";

const files: Record<RadioLine["voice"], Record<string, string>> = clips;

export interface EffortEnding {
  secondsLeft: number;
  /** Average planned watts of the effort divided by threshold, 1.25 for 125% */
  intensity: number;
  /** 1 for the first hard effort of the ride */
  effortNumber: number;
  featureName?: string;
}

export class TeamRadio {
  private shouts = new ShoutDeck();
  private ctx = new AudioContext();
  private loaded = new Map<string, Promise<AudioBuffer>>();
  private playing?: Transmission;
  /** Goes up with every message, so that a late one knows it was replaced */
  private turn = 0;
  /** Recordings that came with the rider's own courses */
  private own: Awaited<ReturnType<typeof loadClips>> = { director: {}, commentator: {} };
  private ready = loadClips().then((found) => void (this.own = found));

  /** Fetches the clips of a beat ahead of time */
  async prepare(beat: StoryBeat): Promise<void> {
    await this.ready;
    for (const line of radioLines(beat)) void this.load(line)?.catch(() => {});
  }

  say(beat: StoryBeat): Promise<void> {
    return this.send(radioLines(beat));
  }

  /** Whether the director has recorded this sentence */
  knows = (text: string): boolean => text in files.director || text in this.own.director;

  /** Says sentences of the director one after another. Nothing is said when one has no recording. */
  sayLines(texts: string[]): Promise<void> {
    if (!texts.length || !texts.every(this.knows)) return Promise.resolve();
    return this.send(texts.map((text) => ({ voice: "director" as const, text })));
  }

  /** A shout for the last seconds of a hard effort. It cuts off what is being said. */
  effortEnding({ secondsLeft, intensity }: EffortEnding): Promise<void> {
    if (secondsLeft < 4) return Promise.resolve();
    return this.send([{ voice: "director", text: this.shouts.next(intensity) }]);
  }

  check(): Promise<void> {
    return this.send([{ voice: "director", text: RADIO_CHECK }]);
  }

  stop(): void {
    this.turn++;
    this.playing?.stop();
    this.playing = undefined;
    window.speechSynthesis?.cancel();
  }

  close(): void {
    this.stop();
    void this.ctx.close();
  }

  private load({ voice, text }: RadioLine): Promise<AudioBuffer> | undefined {
    const own = this.own[voice][text];
    const file = files[voice][text] ?? (own && `${voice}:${text}`);
    if (!file) return undefined;
    let clip = this.loaded.get(file);
    if (!clip) {
      clip = fetch(files[voice][text] ? `/radio/${file}.mp3` : `data:audio/mpeg;base64,${own}`).then(async (r) => {
        if (!r.ok) throw new Error(`Radio clip ${file}: ${r.status}`);
        return this.ctx.decodeAudioData(await r.arrayBuffer());
      });
      clip.catch(() => this.loaded.delete(file));
      this.loaded.set(file, clip);
    }
    return clip;
  }

  private async send(lines: RadioLine[]): Promise<void> {
    this.stop();
    const turn = this.turn;
    void this.ctx.resume();
    await this.ready;
    if (turn !== this.turn) return;
    const wanted = lines.map((l) => this.load(l));
    // A race file of the rider's own may come without recordings
    const ready = wanted.includes(undefined) ? undefined : await Promise.all(wanted).catch(() => undefined);
    if (turn !== this.turn) return;
    if (ready) this.playing = transmit(this.ctx, ready as AudioBuffer[], this.ctx.currentTime + 0.05);
    else this.speakWithSystemVoice(lines);
  }

  /** The browser's own voice can't be filtered, so only the radio around it is ours */
  private speakWithSystemVoice(lines: RadioLine[]): void {
    const synth = window.speechSynthesis;
    if (!synth) return;
    const turn = this.turn;
    const text = lines.map((l) => l.text).join(" ");
    const words = new SpeechSynthesisUtterance(text);
    // Some browsers never report the end, and the hiss must not run on
    const longestS = 4 + text.length / 10;
    const english = synth.getVoices().filter((v) => v.lang.startsWith("en"));
    words.voice = english.find((v) => /natural|premium|enhanced|google/i.test(v.name)) ?? english[0] ?? null;
    words.onstart = () => {
      if (turn === this.turn) this.playing = transmit(this.ctx, [], this.ctx.currentTime, longestS);
    };
    words.onend = () => {
      if (turn !== this.turn) return;
      this.playing?.stop();
      this.playing = transmit(this.ctx, [], this.ctx.currentTime);
    };
    synth.speak(words);
  }
}
