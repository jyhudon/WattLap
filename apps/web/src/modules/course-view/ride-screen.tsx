"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, Volume2, VolumeX, X } from "lucide-react";
import { CompanionClock, type ClockSnapshot, type CourseModel } from "@wattlap/course-model";
import { getZoneColor } from "@/lib/constants";
import { formatTime } from "@/lib/format";
import { CourseCanvas } from "./course-canvas";
import { positionAt, reservePct } from "./position";
import { TeamRadio } from "./team-radio";
import { clearRide, saveRideClock, saveRideWorkout } from "./saved-ride";
import type { CourseWorkout } from "./types";

interface RideScreenProps {
  workout: CourseWorkout;
  model: CourseModel;
  /** Set when picking up a ride after a reload */
  resumeFrom?: ClockSnapshot;
  onClose: () => void;
}

const WINDOW_S = 300;
const BEHIND_S = 30;
const FRAME_MS = 50;

export function RideScreen({ workout, model, resumeFrom, onClose }: RideScreenProps) {
  const root = useRef<HTMLDivElement>(null);
  const clock = useMemo(() => new CompanionClock(model.totalSeconds, resumeFrom), [model, resumeFrom]);
  const [, redraw] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const radio = useRef<TeamRadio>(null);
  const [voice, setVoice] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const { state, second } = clock.current();
  const here = positionAt(model, second);

  /** Every change to the clock goes through here, so it is always saved */
  const change = (action: () => void) => {
    action();
    saveRideClock(clock.snapshot());
    redraw((n) => n + 1);
  };

  // Screen refresh. The clock itself runs on timestamps.
  useEffect(() => {
    const timer = setInterval(() => redraw((n) => n + 1), FRAME_MS);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (countdown === null) return;
    const timer = setTimeout(() => {
      if (countdown > 1) return setCountdown(countdown - 1);
      setCountdown(null);
      saveRideWorkout(workout);
      change(() => clock.start());
    }, 1000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countdown]);

  useEffect(() => {
    root.current?.focus();
    root.current?.requestFullscreen?.().catch(() => {});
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

  const finished = state === "finished";
  useEffect(() => {
    if (finished) clearRide();
  }, [finished]);

  const beat = state === "ready" ? undefined : here.beat;
  useEffect(() => {
    setShowAll(false);
    // Speak only what was just reached, not what a jump skipped over
    if (!voice || !beat || clock.current().state !== "riding" || second - beat.atS > 5) return;
    void radio.current?.say(beat);
    const next = model.story[model.story.indexOf(beat) + 1];
    if (next) radio.current?.prepare(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beat, voice]);

  /** The first press also unlocks sound in the browser */
  const toggleVoice = () => {
    if (voice) {
      radio.current?.stop();
    } else {
      radio.current ??= new TeamRadio();
      void radio.current.check();
    }
    setVoice(!voice);
  };

  /** Short messages are shown whole */
  const whole = showAll || (beat?.text.length ?? 0) <= 110;
  const sentences = beat?.text.match(/(?:[^.!?]|[.](?=\d))+[.!?]*/g) ?? [];
  const upNext = here.feature ?? here.next;
  const riding = state === "riding";
  const fraction = second / model.totalSeconds;

  return (
    <div
      ref={root}
      role="dialog"
      aria-label={`${model.raceName} ride`}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
        if (e.key === " " && e.target === e.currentTarget) {
          e.preventDefault();
          if (riding || state === "paused") change(() => (riding ? clock.pause() : clock.resume()));
        }
      }}
      className="fixed inset-0 z-50 flex flex-col gap-3 overflow-auto bg-background p-4 outline-none lg:p-6"
    >
      <div className="flex items-center justify-between gap-4">
        <p className="font-heading text-xl font-bold text-[#C5BCA1] lg:text-3xl">
          <span className="mr-3 opacity-70">
            {here.sectorNumber}/{model.sectors.length}
          </span>
          {here.sectorName}
        </p>
        <div className="flex items-center gap-4">
          <p className="whitespace-nowrap font-mono text-xl tabular-nums lg:text-3xl">
            {formatTime(second)} <span className="opacity-60">/ {formatTime(model.totalSeconds)}</span>
          </p>
          <button
            className="ghost-btn h-16 w-16 justify-center !p-0"
            aria-label={voice ? "Turn team radio off" : "Turn team radio on"}
            aria-pressed={voice}
            onClick={toggleVoice}
          >
            {voice ? <Volume2 /> : <VolumeX />}
          </button>
          <button className="ghost-btn h-16 w-16 justify-center !p-0" aria-label="Close ride view" onClick={onClose}>
            <X />
          </button>
        </div>
      </div>

      <div className="relative min-h-[180px] flex-1 overflow-hidden rounded border border-border bg-black/20">
        <CourseCanvas
          model={model}
          cp={workout.athlete.CP}
          fromS={second - BEHIND_S}
          toS={second - BEHIND_S + WINDOW_S}
          riderS={second}
          labelSize={22}
        />
        {countdown !== null && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60 font-heading text-[160px] font-bold">
            {countdown}
          </div>
        )}
        {state === "ready" && countdown === null && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-black/60 p-4 text-center">
            <p className="max-w-2xl font-body text-xl lg:text-2xl">
              Load the exported workout in your training app. Press Start here, then start the workout when the count reaches zero.
            </p>
            <button className="ghost-btn h-20 !px-14 !text-2xl" onClick={() => setCountdown(3)}>
              Start
            </button>
          </div>
        )}
        {finished && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-black/70 p-4 text-center">
            <p className="font-heading text-4xl font-bold lg:text-6xl">{model.raceName} finished</p>
            <p className="font-body text-xl lg:text-2xl">
              {model.features.length} race features in {formatTime(model.totalSeconds)}
            </p>
            <button className="ghost-btn h-16 !text-xl" onClick={onClose}>
              Done
            </button>
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[auto_auto_1fr_auto]">
        <Metric label="Target">
          <span style={{ borderBottom: `6px solid ${getZoneColor(here.sample.targetW, workout.athlete.CP)}` }}>
            {Math.round(here.sample.targetW)} W
          </span>
        </Metric>
        <Metric label="Planned reserve">{reservePct(here.sample, workout.athlete)}%</Metric>
        <Metric label={here.feature ? `Now, ${formatTime(here.feature.endS - second)} left` : upNext ? `In ${formatTime(upNext.startS - second)}` : "To the finish"}>
          <span className="block truncate font-heading !text-[34px] lg:!text-[40px]" title={upNext?.name}>
            {upNext?.name ?? formatTime(model.totalSeconds - second)}
          </span>
          {upNext && upNext.avgGradientPct > 0 && (
            <span className="block font-body text-lg opacity-80">
              {upNext.avgGradientPct}% average{upNext.surface !== "tarmac" && `, ${upNext.surface}`}
            </span>
          )}
        </Metric>
        <Metric label={model.realRaceKm > 0 ? "Real race km" : "Distance"}>
          {model.realRaceKm > 0 ? (
            <>
              {Math.floor(here.sample.realRaceKm)}
              <span className="text-2xl opacity-60"> of {Math.round(model.realRaceKm)}</span>
              <span className="block font-body text-lg opacity-80">
                Condensed: {here.sample.km.toFixed(1)} of {model.totalKm.toFixed(1)} km
              </span>
            </>
          ) : (
            `${here.sample.km.toFixed(1)} km`
          )}
        </Metric>
      </div>

      <button
        className="min-h-[124px] rounded border-l-8 border-[#C5BCA1] bg-card px-5 py-3 text-left"
        onClick={() => setShowAll(!showAll)}
        aria-expanded={showAll}
      >
        {beat && (
          <>
            <span className="font-heading text-base font-bold uppercase tracking-[0.1em] text-[#C5BCA1]">
              {beat.kind === "history" ? `${beat.title}: race history` : beat.title}
            </span>
            <span className="block font-body text-[28px] leading-tight">
              {(whole ? sentences : sentences.slice(0, 2)).join("")}
              {!whole && sentences.length > 2 && <span className="opacity-60"> … more</span>}
            </span>
          </>
        )}
      </button>

      <div className="relative h-14 overflow-hidden rounded border border-border">
        <CourseOverview model={model} cp={workout.athlete.CP} />
        <div className="absolute inset-y-0 w-1 bg-white" style={{ left: `${fraction * 100}%` }} />
      </div>

      {(riding || state === "paused") && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            className="ghost-btn h-16 !text-lg"
            onClick={() => change(() => (riding ? clock.pause() : clock.resume()))}
          >
            {riding ? <Pause /> : <Play />}
            {riding ? "Pause" : "Resume"}
          </button>
          {[-30, -5, 5, 30].map((s) => (
            <button
              key={s}
              className="ghost-btn h-16 !px-5 font-mono !text-lg"
              aria-label={`Move ${Math.abs(s)} seconds ${s < 0 ? "back" : "forward"}`}
              onClick={() => change(() => clock.nudge(s))}
            >
              {s > 0 ? `+${s}` : s} s
            </button>
          ))}
          {here.next && (
            <button
              className="ghost-btn h-16 !text-base !normal-case !tracking-normal"
              onClick={() => change(() => clock.jumpTo(here.next!.startS))}
            >
              I&apos;m at the start of {here.next.name}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Metric({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded border border-border bg-card px-5 py-3">
      <p className="font-body text-base text-[#C5BCA1]">{label}</p>
      <div className="font-mono text-[48px] leading-tight tabular-nums">{children}</div>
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
