"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PictureInPicture2, Volume2, VolumeX, X } from "lucide-react";
import type { FitnessSignature } from "@wattlap/core";
import { RouteRide, type Reading, type RideView, type RouteWorkout } from "@wattlap/zwift-routes";
import { getZoneColor } from "@/lib/constants";
import { TeamRadio } from "../course-view/team-radio";
import { RouteCanvas } from "./route-canvas";
import { rideLog, saveRideLog, startLog } from "./ride-log";
import { Tones } from "./tones";
import type { ZwiftWindow } from "./zwift-window";

declare const documentPictureInPicture: { requestWindow(size: { width: number; height: number }): Promise<Window> } | undefined;

interface RideGuideProps {
  workout: RouteWorkout;
  athlete: FitnessSignature;
  /** Already shared. Left out for a demo ride. */
  source?: ZwiftWindow;
  onClose: (message?: string) => void;
}

const DEMO_SPEED = 20;
const BLIND_WARNING_S = 20;
const VIEW_BEHIND_KM = 0.5;
const VIEW_KM = 5;

const distance = (km: number) => (km < 1 ? `${Math.max(0, Math.round(km * 20) * 50)} m` : `${km.toFixed(1)} km`);

export function RideGuide({ workout, athlete, source, onClose }: RideGuideProps) {
  const root = useRef<HTMLDivElement>(null);
  const ride = useRef<RouteRide>(null);
  ride.current ??= new RouteRide(workout, athlete);
  const radio = useRef<TeamRadio>(null);
  const tones = useRef<Tones>(null);
  const [view, setView] = useState<RideView>();
  const [status, setStatus] = useState<{ text: string; bad?: boolean }>({ text: "Looking for Zwift's numbers" });
  const [sound, setSound] = useState(true);
  const soundOn = useRef(true);
  const [floating, setFloating] = useState<Window>();
  const close = useRef(onClose);
  close.current = onClose;
  const ending = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    // In development React runs this effect, cleans up and runs it again. Keep the shared window open then.
    clearTimeout(ending.current);
    const voice = (radio.current = new TeamRadio());
    const beeps = (tones.current = new Tones());
    if (!source) beeps.on = false;
    const started = performance.now();
    startLog();

    const take = (reading: Reading, seconds: number) => {
      const next = ride.current!.take(reading, seconds);
      rideLog.push({ t: Math.round((performance.now() - started) / 100) / 10, ...reading, km: next && +next.km.toFixed(3), target: next?.target, reserve: next && +next.reserve.toFixed(2) });
      if (!next) return setStatus({ text: "Looking for your distance in the Zwift window" });
      setView(next);
      if (next.now.beat && soundOn.current) void voice.say(next.now.beat);
      if (next.now.change) beeps.change(next.now.change === "up");
      else if (next.now.soon) beeps.soon();
      setStatus(
        !source
          ? { text: `Demo ride, ${DEMO_SPEED} times faster than real life` }
          : next.blindFor > BLIND_WARNING_S
            ? { text: "I can't read your distance, so I'm going by your last speed. Check your place below.", bad: true }
            : { text: "Following your ride in Zwift" },
      );
    };

    let timer: ReturnType<typeof setInterval> | undefined;
    if (source) {
      source.onReading = take;
      source.onProblem = (p) =>
        setStatus({
          text: p === "no-picture" ? "No new picture from Zwift. Is it paused or minimised?" : "I can't find Zwift's numbers. Is the ride on screen, and the window large?",
          bad: true,
        });
      source.onEnd = () => close.current("The shared window was closed, so the guide stopped.");
    } else {
      let t = 0;
      timer = setInterval(() => {
        const s = workout.samples[t];
        if (!s) return clearInterval(timer);
        const before = workout.samples[Math.max(0, t - 1)]!;
        take({ distanceKm: Math.floor(s.km * 10) / 10, speedKmh: t ? (s.km - before.km) * 3600 : 0, power: Math.round(s.targetW + Math.sin(t) * 8) }, t ? DEMO_SPEED : 1);
        t += DEMO_SPEED;
      }, 1000);
    }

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
    root.current?.focus();
    return () => {
      closed = true;
      clearInterval(timer);
      ending.current = setTimeout(() => source?.stop());
      document.removeEventListener("visibilitychange", keepAwake);
      void lock?.release();
      voice.close();
      beeps.close();
    };
  }, [source, workout]);

  useEffect(() => () => floating?.close(), [floating]);

  const float = async () => {
    if (floating || typeof documentPictureInPicture === "undefined") return;
    const pip = await documentPictureInPicture.requestWindow({ width: 380, height: 330 });
    document.querySelectorAll('style, link[rel="stylesheet"]').forEach((e) => pip.document.head.append(e.cloneNode(true)));
    pip.document.documentElement.className = document.documentElement.className;
    pip.document.body.className = document.body.className;
    pip.document.title = "WattLap guide";
    pip.addEventListener("pagehide", () => setFloating(undefined));
    setFloating(pip);
  };

  const toggleSound = () => {
    soundOn.current = !sound;
    if (tones.current) tones.current.on = !sound && !!source;
    if (sound) radio.current?.stop();
    setSound(!sound);
  };

  const target = <Target view={view} cp={athlete.CP} />;
  const from = Math.max(0, Math.min((view?.km ?? 0) - VIEW_BEHIND_KM, workout.km - VIEW_KM));

  return (
    <div
      ref={root}
      role="dialog"
      aria-label={`${workout.name} ride`}
      tabIndex={-1}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className="fixed inset-0 z-50 flex flex-col gap-3 overflow-auto bg-background p-4 outline-none lg:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className={`font-body text-lg ${status.bad ? "text-destructive-text" : ""}`}>
          {status.text}
        </p>
        <div className="flex items-center gap-3">
          {typeof window !== "undefined" && "documentPictureInPicture" in window && (
            <button className="ghost-btn h-12" onClick={float} disabled={!!floating}>
              <PictureInPicture2 className="h-4 w-4" />
              Float over Zwift
            </button>
          )}
          <button className="ghost-btn h-12 w-12 justify-center !p-0" aria-label={sound ? "Turn sound off" : "Turn sound on"} aria-pressed={sound} onClick={toggleSound}>
            {sound ? <Volume2 /> : <VolumeX />}
          </button>
          <button className="ghost-btn h-12 w-12 justify-center !p-0" aria-label="Stop the guide" onClick={() => onClose()}>
            <X />
          </button>
        </div>
      </div>

      <div className="shrink-0 rounded border border-border bg-card">
        {floating ? <p className="p-6 text-center font-body text-lg">The target is in the small window over Zwift.</p> : target}
      </div>
      {floating && createPortal(target, floating.document.body)}

      <div className="min-h-[72px] shrink-0 rounded border-l-8 border-[#C5BCA1] bg-card px-5 py-3">
        {view?.beat && (
          <>
            <p className="font-heading text-sm font-bold uppercase tracking-[0.1em] text-[#C5BCA1]">{view.beat.title}</p>
            <p className="font-body text-xl">{view.beat.text}</p>
          </>
        )}
      </div>

      <div className="min-h-[170px] flex-1 overflow-hidden rounded border border-border bg-black/20">
        <RouteCanvas workout={workout} cp={athlete.CP} fromKm={from} toKm={Math.min(workout.km, from + VIEW_KM)} riderKm={view?.km} labelSize={16} />
      </div>
      <div className="h-16 shrink-0 overflow-hidden rounded border border-border">
        <RouteCanvas workout={workout} cp={athlete.CP} riderKm={view?.km} labelSize={1} />
      </div>

      <div className="flex flex-wrap items-center gap-3 font-body">
        <span className="font-mono tabular-nums">
          {(view?.km ?? 0).toFixed(2)} of {workout.km.toFixed(1)} km
        </span>
        <button className="ghost-btn" disabled={!view} onClick={() => setView(ride.current!.shift(-0.1))}>
          Back 0.1 km
        </button>
        <button className="ghost-btn" disabled={!view} onClick={() => setView(ride.current!.shift(0.1))}>
          Forward 0.1 km
        </button>
        <button className="ghost-btn" disabled={!view} onClick={() => setView(ride.current!.atStart())}>
          I&apos;m at the route start
        </button>
        <button className="ghost-btn ml-auto" onClick={saveRideLog}>
          Save the ride log
        </button>
      </div>
    </div>
  );
}

/** The part that also floats over Zwift */
function Target({ view, cp }: { view?: RideView; cp: number }) {
  if (!view || view.done)
    return <p className="p-8 text-center font-heading text-3xl font-bold">{view ? "Route complete" : "Waiting for Zwift"}</p>;
  const { step, next, target, power } = view;
  const off = power === undefined ? 0 : power - target;
  const close = Math.abs(off) <= target * 0.05;
  return (
    <div className="flex flex-col items-center gap-1 px-4 py-3 text-center tabular-nums">
      <p className="font-heading text-xl font-bold">
        {step.label}
        {step.gradePct !== undefined && `, ${step.gradePct}%`}
      </p>
      <p className="font-mono text-[88px] font-bold leading-none">
        {target}
        <span className="ml-2 text-3xl font-normal">W</span>
      </p>
      <div className="h-1.5 w-40 rounded" style={{ background: getZoneColor(target, cp) }} />
      {view.eased && <p className="font-body text-base text-destructive-text">Lowered from {step.watts} W to save your legs</p>}
      <div aria-hidden className="relative my-1.5 h-3 w-full max-w-md rounded bg-black/40">
        <span className="absolute inset-y-0 left-[42%] w-[16%] rounded bg-[#5A7256]" />
        {power !== undefined && (
          <span className="absolute -inset-y-1 w-1 -translate-x-1/2 rounded bg-white" style={{ left: `${Math.min(99, Math.max(1, 50 + (off / target) * 160))}%` }} />
        )}
      </div>
      <p className="font-body text-lg">
        {power === undefined ? "Power not read" : `You: ${power} W, ${close ? "on target" : `${Math.abs(off)} ${off > 0 ? "over" : "under"}`}`}
      </p>
      <p className="font-heading text-2xl font-bold">{distance(view.leftKm)} left</p>
      <p className="font-body text-lg text-[#C9C1AA]">{next ? `Then ${next.watts} W: ${next.label}` : "Then the finish"}</p>
    </div>
  );
}
