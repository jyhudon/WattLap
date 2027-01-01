/** Smart trainer over Web Bluetooth (Chrome and Edge). Sends slopes and reads power, cadence and speed. */
import {
  ACCEPTED,
  askForControl,
  crankRpm,
  NOT_PERMITTED,
  readAnswer,
  readBikeData,
  readPowerData,
  slopeMessage,
  UUID,
  type Reading,
  type RoadTrainer,
} from "@wattlap/trainer";

// The part of Web Bluetooth used here. TypeScript has no types for it.
interface Characteristic extends EventTarget {
  value?: DataView;
  startNotifications(): Promise<unknown>;
  writeValueWithResponse(data: ArrayBuffer): Promise<void>;
}
interface Service {
  getCharacteristic(id: number): Promise<Characteristic>;
}
interface Device extends EventTarget {
  name?: string;
  gatt: { connected: boolean; connect(): Promise<{ getPrimaryService(id: number): Promise<Service> }>; disconnect(): void };
}
interface Bluetooth {
  requestDevice(options: object): Promise<Device>;
}

export type Link = "off" | "connecting" | "on" | "lost";

const bluetooth = () => (navigator as Navigator & { bluetooth?: Bluetooth }).bluetooth;
export const canConnect = () => bluetooth() !== undefined;

const ANSWER_MS = 4000;
const RETRY_S = [1, 2, 4, 8, 15, 30, 30, 30];

export class BluetoothTrainer implements RoadTrainer {
  link: Link = "off";
  name = "";
  problem = "";
  onReading: (r: Reading) => void = () => {};
  onLink: () => void = () => {};

  private device?: Device;
  private control?: Characteristic;
  private wanted = false;
  private queue: Promise<unknown> = Promise.resolve();
  private pending?: { command: number; finish: (code: number) => void };
  private nextSlope?: number;
  private sending = false;
  private hasBikePower = false;
  private hasBikeCadence = false;
  private crank?: { revs: number; time: number; at: number };

  get connected(): boolean {
    return this.link === "on";
  }

  /** Must be called from a click. Opens the browser's list of trainers. */
  async connect(): Promise<void> {
    this.problem = "";
    try {
      const device = await bluetooth()!.requestDevice({
        filters: [{ services: [UUID.fitnessMachine] }, { namePrefix: "KICKR" }, { namePrefix: "Wahoo KICKR" }],
        optionalServices: [UUID.fitnessMachine, UUID.cyclingPower],
      });
      this.device?.removeEventListener("gattserverdisconnected", this.dropped);
      this.device = device;
      this.name = device.name ?? "Trainer";
      device.addEventListener("gattserverdisconnected", this.dropped);
      this.wanted = true;
      this.change("connecting");
      await this.open();
    } catch (error) {
      const { name, message } = error as Error;
      this.wanted = false;
      this.problem =
        name === "NotFoundError" ? "No trainer was chosen. Pedal to wake it, then try again." : `Could not connect: ${message}`;
      this.device?.gatt.disconnect();
      this.change("off");
    }
  }

  async disconnect(): Promise<void> {
    if (!this.wanted) return;
    this.wanted = false;
    if (this.control) {
      await this.queue;
      await this.command(slopeMessage(0));
    }
    this.device?.gatt.disconnect();
    this.change("off");
  }

  /** Only the newest slope matters, so one that waits is replaced */
  setSlope(pct: number): void {
    this.nextSlope = pct;
    if (!this.sending) void this.sendSlopes();
  }

  private async sendSlopes(): Promise<void> {
    this.sending = true;
    while (this.nextSlope !== undefined && this.control) {
      const message = slopeMessage(this.nextSlope);
      this.nextSlope = undefined;
      let code = await this.command(message);
      // Another app took control: ask for it once more
      if (code === NOT_PERMITTED && (await this.command(askForControl())) === ACCEPTED) code = await this.command(message);
      const problem = code === ACCEPTED ? "" : "The trainer does not take the slope. Is another app controlling it?";
      if (this.connected && problem !== this.problem) {
        this.problem = problem;
        this.onLink();
      }
    }
    this.sending = false;
  }

  private change(link: Link): void {
    this.link = link;
    this.onLink();
  }

  private async open(): Promise<void> {
    this.hasBikePower = this.hasBikeCadence = false;
    this.crank = undefined;
    const server = await this.device!.gatt.connect();
    const machine = await server.getPrimaryService(UUID.fitnessMachine);
    await listen(machine, UUID.bikeData, (v) => {
      const d = readBikeData(v);
      this.hasBikePower ||= d.watts !== undefined;
      this.hasBikeCadence ||= d.rpm !== undefined;
      this.onReading(d);
    });
    this.control = await listen(machine, UUID.control, (v) => {
      const answer = readAnswer(v);
      if (answer && answer.command === this.pending?.command) this.pending.finish(answer.code);
    });
    // Some trainers give power or cadence only here
    const power = await server.getPrimaryService(UUID.cyclingPower).catch(() => undefined);
    if (power) await listen(power, UUID.powerData, (v) => this.readPower(v)).catch(() => undefined);
    if ((await this.command(askForControl())) !== ACCEPTED) {
      throw new Error("the trainer did not give control. Close other apps that control it.");
    }
    this.change("on");
  }

  private readPower(v: DataView): void {
    const d = readPowerData(v);
    const reading: Reading = {};
    if (!this.hasBikePower) reading.watts = d.watts;
    if (!this.hasBikeCadence && d.crank) {
      const now = Date.now();
      const rpm = this.crank && crankRpm(this.crank, d.crank);
      if (rpm !== undefined) reading.rpm = rpm;
      else if (this.crank && now - this.crank.at > 3000) reading.rpm = 0;
      if (!this.crank || rpm !== undefined) this.crank = { ...d.crank, at: now };
    }
    if (reading.watts !== undefined || reading.rpm !== undefined) this.onReading(reading);
  }

  /** One command at a time. Resolves with the trainer's answer, 0 when there is none. */
  private command(message: ArrayBuffer): Promise<number> {
    const job = this.queue.then(
      () =>
        new Promise<number>((resolve) => {
          if (!this.control) return resolve(0);
          const finish = (code: number) => {
            clearTimeout(timer);
            this.pending = undefined;
            resolve(code);
          };
          const timer = setTimeout(() => finish(0), ANSWER_MS);
          this.pending = { command: new Uint8Array(message)[0]!, finish };
          this.control.writeValueWithResponse(message).catch(() => finish(0));
        }),
    );
    this.queue = job;
    return job;
  }

  private dropped = async () => {
    this.control = undefined;
    this.pending?.finish(0);
    if (!this.wanted || this.link !== "on") return;
    this.change("lost");
    for (const wait of RETRY_S) {
      await new Promise((r) => setTimeout(r, wait * 1000));
      if (!this.wanted) return;
      try {
        await this.open();
        return;
      } catch {
        this.control = undefined;
      }
    }
    this.wanted = false;
    this.problem = "The connection did not come back. Press Connect.";
    this.change("off");
  };
}

async function listen(service: Service, id: number, read: (v: DataView) => void): Promise<Characteristic> {
  const c = await service.getCharacteristic(id);
  c.addEventListener("characteristicvaluechanged", () => c.value && read(c.value));
  await c.startNotifications();
  return c;
}
