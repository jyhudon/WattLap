"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, Pause, Play, Volume2, VolumeX, X } from "lucide-react";
import type { CourseModel } from "@wattlap/course-model";
import { fitFile, LiveRide, plannedStrain, type RideSettings, type RideSnapshot } from "@wattlap/trainer";
import { getZoneColor } from "@/lib/constants";
import { formatTime } from "@/lib/format";
import { CourseCanvas } from "@/modules/course-view/course-canvas";
import { positionAt } from "@/modules/course-view/position";
import { TeamRadio } from "@/modules/course-view/team-radio";
import type { CourseWorkout } from "@/modules/course-view/types";
import { BluetoothTrainer, canConnect } from "./bluetooth-trainer";
import { RideSettingsForm } from "./ride-settings-form";
import { steadyTimer } from "./steady-timer";
import { clearPlayerRide, loadSettings, saveRideProgress, saveRideStart, saveSettings } from "./storage";

interface PlayerScreenProps {
  workout: CourseWorkout;
  model: CourseModel;
  /** Set when picking up a ride after a reload */
  resumeFrom?: RideSnapshot;
  /** An earlier ride is kept that starting this one would replace */
  replacesRide?: boolean;
  onClose: () => void;
}

const WINDOW_S = 300;
const BEHIND_S = 30;
const TICK_MS = 100;
const SAVE_EVERY_S = 10;
const WARN_S = 10;

export function PlayerScreen({ workout, model, resumeFrom, replacesRide, onClose }: PlayerScreenProps) {
  const root = useRef<HTMLDivElement>(null);
  const [, redraw] = useState(0);
  const [settings, setSettings] = useState<RideSettings>(loadSettings);
  const [voice, setVoice] = useState(true);
  const [ended, setEnded] = useState(false);
  const [fileSaved, setFileSaved] = useState(false);
  const radio = useRef<TeamRadio>(null);
  /** Saved as a file, so closing need not keep the ride */
  const saved = useRef(false);
  const trainer = useMemo(() => new BluetoothTrainer(), []);
  const ride = useMemo(
    () => new LiveRide(model, workout.athlete, trainer, loadSettings(), resumeFrom),
    [model, workout, trainer, resumeFrom],
  );
  const planned = useMemo(
    () => plannedStrain(model.samples.map((s) => s.targetW), workout.athlete),
    [model, workout],
  );

  useEffect(() => {
    trainer.onReading = (r) => ride.read(r);
    trainer.onLink = () => {
      if (trainer.connected) ride.reconnected();
      redraw((n) => n + 1);
    };
    let savedAt = 0;
    const save = () => {
      savedAt = ride.log.seconds.length;
      if (savedAt > 0) saveRideProgress(ride.snapshot());
    };
    const stopTimer = steadyTimer(TICK_MS, () => {
      ride.tick();
      if (ride.log.seconds.length - savedAt >= SAVE_EVERY_S) save();
      redraw((n) => n + 1);
    });
    window.addEventListener("pagehide", save);
    return () => {
      stopTimer();
      window.removeEventListener("pagehide", save);
      ride.pause();
      if (saved.current) clearPlayerRide();
      else if (ride.log.seconds.length > savedAt) save();
    };
  }, [ride, trainer]);

  useEffect(() => {
    root.current?.focus();
    let lock: WakeLockSentinel | undefined;
    let closed = false;
    const keepAwake = async () => {
      if (document.visibilityState !== "visible") return;
      const next = await navigator.wakeLock?.request("screen").catch(() => undefined);
      if (closed) void next?.release();
      else lock = next;
    };
    void keepAwake();
    document.addEventListener("visibilitychange", keepAwake);
    return () => {
      closed = true;
      document.removeEventListener("visibilitychange", keepAwake);
      void lock?.release();
      radio.current?.close();
      radio.current = null;
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  const { state, second, livePowerW } = ride.current();
  const finished = state === "finished" || ended;
  const riding = state === "riding";
  const { waiting } = ride;
  const here = positionAt(model, second);
  const { xss } = ride.log.strain;
  const target = ride.targetAt(second);
  const change = ride.nextChange(second);
  const upNext = here.feature ?? here.next;
  const ridden = ride.log.seconds.length > 0;

  useEffect(() => {
    if (state === "finished") saveRideProgress(ride.snapshot());
  }, [state, ride]);

  /** Sound may start only from a click */
  const turnRadio = (on: boolean) => {
    setVoice(on);
    if (!on) {
      radio.current?.stop();
      ride.radio = undefined;
      return;
    }
    radio.current ??= new TeamRadio();
    ride.radio = radio.current;
  };

  const go = () => {
    setEnded(false);
    if (voice) {
      const first = !radio.current;
      turnRadio(true);
      if (first && ride.cadence < 30) void radio.current?.check();
      if (!ridden && model.story[0]) radio.current?.prepare(model.story[0]);
    }
    if (!ridden) {
      clearPlayerRide();
      saveRideStart(workout);
    }
    ride.resume();
  };

  const update = (next: RideSettings) => {
    setSettings(next);
    saveSettings(next);
    ride.settings = next;
  };

  const close = () => {
    void trainer.disconnect();
    saved.current = finished && fileSaved;
    onClose();
  };

  const saveFile = () => {
    const file = fitFile(ride.log.seconds, model.samples);
    const url = URL.createObjectURL(new Blob([file], { type: "application/octet-stream" }));
    const a = document.createElement("a");
    const day = new Date(ride.log.seconds[0]![0] * 1000).toLocaleDateString("en-CA");
    a.href = url;
    a.download = `WattLap ${model.raceName} ${day}.fit`.replace(/[/\\:]/g, "-");
    a.click();
    URL.revokeObjectURL(url);
    setFileSaved(true);
  };

  return (
    <div
      ref={root}
      role="dialog"
      aria-label={`${model.raceName} workout player`}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key !== " " || e.target !== e.currentTarget || finished) return;
        e.preventDefault();
        if (riding) ride.pause();
        else if (trainer.connected) go();
      }}
      className="fixed inset-0 z-50 flex flex-col gap-3 overflow-auto bg-background p-3 outline-none lg:p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate font-heading text-lg font-bold text-[#C5BCA1] lg:text-2xl">
          <span className="mr-3 opacity-70">
            {here.sectorNumber}/{model.sectors.length}
          </span>
          {here.sectorName}
        </p>
        <div className="flex items-center gap-2">
          <p className="whitespace-nowrap font-mono text-lg tabular-nums lg:text-2xl" data-testid="clock">
            {formatTime(second)} <span className="opacity-60">/ {formatTime(model.totalSeconds)}</span>
          </p>
          <IconButton label={voice ? "Turn race radio off" : "Turn race radio on"} pressed={voice} onClick={() => turnRadio(!voice)}>
            {voice ? <Volume2 /> : <VolumeX />}
          </IconButton>
          <IconButton
            label="Full screen"
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen();
              else root.current?.requestFullscreen?.().catch(() => {});
            }}
          >
            <Maximize2 />
          </IconButton>
          <IconButton label="Close the player" onClick={close}>
            <X />
          </IconButton>
        </div>
      </div>

      {trainer.link === "lost" && (
        <Notice>Connection to the trainer lost. Reconnecting, and the race waits for you.</Notice>
      )}
      {trainer.problem && <Notice>{trainer.problem}</Notice>}

      {finished ? (
        <Panel>
          <p className="font-heading text-3xl font-bold lg:text-5xl">
            {state === "finished" ? `${model.raceName} finished` : "Ride ended"}
          </p>
          {ridden && (
            <dl className="grid grid-cols-2 gap-x-10 gap-y-3 font-mono text-2xl tabular-nums sm:grid-cols-4">
              <Total label="Ridden">{formatTime(ride.log.seconds.length)}</Total>
              <Total label="Average">{Math.round(ride.log.averageWatts)} W</Total>
              <Total label="XSS">{xss.total.toFixed(1)}</Total>
              <Total label="Low / high / peak">
                {xss.low.toFixed(1)} / {xss.high.toFixed(1)} / {xss.peak.toFixed(1)}
              </Total>
            </dl>
          )}
          <div className="flex flex-wrap justify-center gap-3">
            {ridden && (
              <button className="ghost-btn h-14 !text-lg" onClick={saveFile}>
                {fileSaved ? "Save again" : "Save ride file"}
              </button>
            )}
            {state !== "finished" && (
              <button className="ghost-btn h-14 !text-lg" onClick={() => setEnded(false)}>
                Back to the ride
              </button>
            )}
            <button className="ghost-btn h-14 !text-lg" onClick={close}>
              Done
            </button>
          </div>
          <p className="max-w-xl font-body text-base opacity-80">
            {fileSaved
              ? "The file is in your downloads. Upload it to Xert or Intervals.icu."
              : "The FIT file can be uploaded to Xert and Intervals.icu. Until you save it, the ride is kept in this browser."}
          </p>
        </Panel>
      ) : !riding ? (
        <Panel>
          <p className="font-heading text-2xl font-bold lg:text-4xl" role="status">
            {waiting === "pedals"
              ? "Pedal to go"
              : waiting === "connection"
                ? "Waiting for the trainer"
                : ridden
                  ? "Paused"
                  : model.raceName}
          </p>
          {!canConnect() && <p className="font-body text-lg">This browser can&apos;t reach your trainer. Open WattLap in Chrome.</p>}
          <div className="flex flex-wrap justify-center gap-3">
            {trainer.link === "off" ? (
              <button className="ghost-btn h-14 !text-lg" disabled={!canConnect()} onClick={() => void trainer.connect()}>
                Connect trainer
              </button>
            ) : (
              <p className="self-center font-body text-lg">
                {trainer.link === "connecting" ? "Connecting…" : trainer.connected ? `${trainer.name} connected` : "Reconnecting…"}
              </p>
            )}
            {waiting === null && (
              <button className="ghost-btn h-14 !px-10 !text-lg" disabled={!trainer.connected} onClick={go}>
                <Play /> {ridden ? "Resume" : "Start"}
              </button>
            )}
            {ridden && (
              <button
                className="ghost-btn h-14 !text-lg"
                onClick={() => {
                  ride.pause();
                  setEnded(true);
                }}
              >
                End ride
              </button>
            )}
          </div>
          <RideSettingsForm settings={settings} onChange={update} />
          {replacesRide && !ridden && (
            <p className="font-body text-base text-[#D4A206]">Starting this ride replaces your last one, which you have not saved as a file.</p>
          )}
        </Panel>
      ) : (
        <div className="relative min-h-[150px] flex-1 overflow-hidden rounded border border-border bg-black/20">
          <CourseCanvas
            model={model}
            cp={workout.athlete.CP}
            fromS={second - BEHIND_S}
            toS={second - BEHIND_S + WINDOW_S}
            riderS={second}
            labelSize={20}
          />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Metric label="Power" note={riding ? howFar(livePowerW, target) : undefined}>
          <span data-testid="power">{Math.round(livePowerW)}</span><Unit>W</Unit>
        </Metric>
        <Metric
          label="Target"
          note={change && change.inS <= WARN_S ? `${Math.round(change.targetW)} W in ${Math.ceil(change.inS)} s` : change ? `for ${formatTime(change.inS)}` : ""}
          strong={!!change && change.inS <= WARN_S}
        >
          <span data-testid="target" style={{ borderBottom: `6px solid ${getZoneColor(target, workout.athlete.CP)}` }}>
            {Math.round(target)}
          </span>
          <Unit>W</Unit>
        </Metric>
        <Metric label="Cadence" note={`range ${settings.cadence.low} to ${settings.cadence.high}`}>
          <span data-testid="cadence">{Math.round(ride.cadence)}</span><Unit>rpm</Unit>
        </Metric>
        <Metric label="Reserve" note={`MPA ${Math.round(ride.log.strain.mpa)} W`}>
          {ride.log.strain.reservePct}%
        </Metric>
        <Metric small label={here.feature ? `Now, ${formatTime(here.feature.endS - second)} left` : upNext ? `In ${formatTime(upNext.startS - second)}` : "To the finish"}>
          <span className="block truncate font-heading" title={upNext?.name}>
            {upNext?.name ?? formatTime(model.totalSeconds - second)}
          </span>
        </Metric>
        <Metric small label="Slope">
          {(Math.round(here.sample.gradientPct * 10) / 10 || 0).toFixed(1)}%
        </Metric>
        <Metric small label="XSS / planned">
          {xss.total.toFixed(0)} <span className="opacity-60">/ {(planned[Math.floor(second) - 1] ?? 0).toFixed(0)}</span>
        </Metric>
        <Metric small label={model.realRaceKm > 0 ? "Real race km" : "Distance"}>
          {model.realRaceKm > 0 ? (
            <>
              {Math.floor(here.sample.realRaceKm)} <span className="opacity-60">/ {Math.round(model.realRaceKm)}</span>
            </>
          ) : (
            `${here.sample.km.toFixed(1)} km`
          )}
        </Metric>
      </div>

      <div className="min-h-[104px] rounded border-l-8 border-[#C5BCA1] bg-card px-4 py-3" aria-live="off">
        {here.beat && (ridden || riding) && (
          <>
            <p className="font-heading text-sm font-bold uppercase tracking-[0.1em] text-[#C5BCA1]">{here.beat.title}</p>
            <p className="font-body text-xl leading-tight lg:text-2xl">{here.beat.text}</p>
          </>
        )}
      </div>

      <div className="relative h-12 shrink-0 overflow-hidden rounded border border-border">
        <CourseOverview model={model} cp={workout.athlete.CP} />
        <div className="absolute inset-y-0 w-1 bg-white" style={{ left: `${(second / model.totalSeconds) * 100}%` }} />
      </div>

      {riding && (
        <div className="flex flex-wrap items-center gap-3">
          <button className="ghost-btn h-14 !text-lg" onClick={() => ride.pause()}>
            <Pause /> Pause
          </button>
          <button
            className="ghost-btn h-14 !text-lg"
            disabled={settings.intensityPct <= 70}
            onClick={() => update({ ...settings, intensityPct: settings.intensityPct - 5 })}
          >
            Easier
          </button>
          <span className="font-mono text-lg tabular-nums" data-testid="intensity">
            {settings.intensityPct}%
          </span>
          <button
            className="ghost-btn h-14 !text-lg"
            disabled={settings.intensityPct >= 120}
            onClick={() => update({ ...settings, intensityPct: settings.intensityPct + 5 })}
          >
            Harder
          </button>
          {change && (
            <button className="ghost-btn h-14 !text-base" onClick={() => ride.jumpTo(second + change.inS)}>
              Skip ahead
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function howFar(watts: number, target: number): string {
  const off = Math.round(watts - target);
  if (Math.abs(off) <= Math.max(8, target * 0.05)) return "on target";
  return off < 0 ? `${-off} W under` : `${off} W over`;
}

function IconButton({ label, pressed, onClick, children }: { label: string; pressed?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button className="ghost-btn h-12 w-12 justify-center !p-0" aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}>
      {children}
    </button>
  );
}

const Panel = ({ children }: { children: React.ReactNode }) => (
  <div className="flex flex-1 flex-col items-center justify-center gap-5 rounded border border-border bg-black/30 p-5 text-center">{children}</div>
);

const Notice = ({ children }: { children: React.ReactNode }) => (
  <p role="alert" className="rounded border border-[#D4A206] bg-card px-4 py-2 font-body text-lg">
    {children}
  </p>
);

const Unit = ({ children }: { children: React.ReactNode }) => <span className="ml-2 font-body text-xl opacity-60">{children}</span>;

const Total = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div>
    <dt className="font-body text-base text-[#C5BCA1]">{label}</dt>
    <dd>{children}</dd>
  </div>
);

function Metric({ label, note, strong, small, children }: { label: string; note?: string; strong?: boolean; small?: boolean; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded border border-border bg-card px-3 py-2 lg:px-4">
      <p className="truncate font-body text-sm text-[#C5BCA1]">{label}</p>
      <div className={`truncate font-mono leading-tight tabular-nums ${small ? "text-xl lg:text-2xl" : "text-[38px] lg:text-[56px]"}`}>{children}</div>
      {note !== undefined && (
        <p className={`min-h-6 truncate font-body text-base ${strong ? "font-semibold text-[#D4A206]" : "opacity-80"}`}>{note}</p>
      )}
    </div>
  );
}

/** The whole course in miniature. It never changes, so it is drawn once. */
function CourseOverview({ model, cp }: { model: CourseModel; cp: number }) {
  return useMemo(
    () => <CourseCanvas model={{ ...model, features: [] }} cp={cp} fromS={0} toS={model.totalSeconds} labelSize={2} />,
    [model, cp],
  );
}
