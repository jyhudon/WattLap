"use client";

import { useEffect, useMemo, useState } from "react";
import { Bike, Maximize2, Pause, Play } from "lucide-react";
import type { ClockSnapshot, CourseModel } from "@wattlap/course-model";
import type { RideSnapshot } from "@wattlap/trainer";
import { formatTime } from "@/lib/format";
import { PlayerScreen } from "@/modules/player/player-screen";
import { clearPlayerRide, loadPlayerRide, type SavedPlayerRide } from "@/modules/player/storage";
import { modelFor } from "./build";
import { CourseCanvas } from "./course-canvas";
import { positionAt } from "./position";
import { RideScreen } from "./ride-screen";
import { clearRide, loadRide, type SavedRide } from "./saved-ride";
import type { CourseWorkout } from "./types";

interface OpenRide {
  workout: CourseWorkout;
  model: CourseModel;
  resumeFrom?: ClockSnapshot;
}

interface OpenPlayer {
  workout: CourseWorkout;
  model: CourseModel;
  resumeFrom?: RideSnapshot;
}

/** Entry point of the optional course view. Loaded only when switched on. */
export default function CourseView({ workout }: { workout: CourseWorkout | null }) {
  const model = useMemo(() => (workout ? modelFor(workout) : null), [workout]);
  const [saved, setSaved] = useState<SavedRide | null>(null);
  const [ride, setRide] = useState<OpenRide | null>(null);

  const [savedPlayer, setSavedPlayer] = useState<SavedPlayerRide | null>(null);
  const [player, setPlayer] = useState<OpenPlayer | null>(null);

  useEffect(() => {
    setSaved(loadRide());
    setSavedPlayer(loadPlayerRide());
  }, []);

  const close = () => {
    setRide(null);
    setSaved(loadRide());
  };

  return (
    <>
      {savedPlayer && !player && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-border bg-card p-4">
          <p className="font-body text-sm">Your last trainer ride is kept here: {formatTime(savedPlayer.ride.ridden.length)} ridden.</p>
          <div className="flex gap-3">
            <button
              className="ghost-btn"
              onClick={() =>
                setPlayer({ workout: savedPlayer.workout, model: modelFor(savedPlayer.workout), resumeFrom: savedPlayer.ride })
              }
            >
              Open
            </button>
            <button
              className="ghost-btn"
              onClick={() => {
                clearPlayerRide();
                setSavedPlayer(null);
              }}
            >
              Discard
            </button>
          </div>
        </div>
      )}
      {saved && !ride && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-border bg-card p-4">
          <p className="font-body text-sm">You have a ride in progress.</p>
          <div className="flex gap-3">
            <button
              className="ghost-btn"
              onClick={() => setRide({ workout: saved.workout, model: modelFor(saved.workout), resumeFrom: saved.clock })}
            >
              Return to ride
            </button>
            <button
              className="ghost-btn"
              onClick={() => {
                clearRide();
                setSaved(null);
              }}
            >
              Discard
            </button>
          </div>
        </div>
      )}
      {workout && model && (
        <CoursePreview workout={workout} model={model} onRide={() => setRide({ workout, model })} onPlay={() => setPlayer({ workout, model })} />
      )}
      {ride && <RideScreen {...ride} onClose={close} />}
      {player && (
        <PlayerScreen
          {...player}
          replacesRide={savedPlayer !== null}
          onClose={() => {
            setPlayer(null);
            // After the closing screen has saved its last seconds
            setTimeout(() => setSavedPlayer(loadPlayerRide()));
          }}
        />
      )}
    </>
  );
}

const SPEEDS = [1, 10, 60];

interface CoursePreviewProps {
  workout: CourseWorkout;
  model: CourseModel;
  /** Follow a ride done in another app */
  onRide: () => void;
  /** Ride on the trainer, here */
  onPlay: () => void;
}

function CoursePreview({ workout, model, onRide, onPlay }: CoursePreviewProps) {
  const [second, setSecond] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(60);

  useEffect(() => {
    setSecond(0);
    setPlaying(false);
  }, [model]);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const step = ((now - last) / 1000) * speed;
      last = now;
      setSecond((s) => Math.min(model.totalSeconds - 1, s + step));
    }, 50);
    return () => clearInterval(timer);
  }, [playing, speed, model]);

  const atEnd = second >= model.totalSeconds - 1;
  useEffect(() => {
    if (atEnd) setPlaying(false);
  }, [atEnd]);

  const here = positionAt(model, second);
  const { sample } = here;

  return (
    <section className="rounded border border-border bg-card p-4 card-glow" aria-label="Course view">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-sm font-bold uppercase tracking-[0.1em] text-[#C5BCA1]">Course</h2>
          <p className="font-body text-xs text-muted-foreground">
            Condensed to {model.totalKm.toFixed(0)} km
            {model.realRaceKm > 0 && ` from the real ${model.realRaceKm.toFixed(0)} km`}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button className="ghost-btn !bg-[#C5BCA1] !text-[#352D27]" onClick={onPlay}>
            <Bike className="h-3.5 w-3.5" />
            Ride on my trainer
          </button>
          <button className="ghost-btn" onClick={onRide}>
            <Maximize2 className="h-3.5 w-3.5" />
            Follow another app
          </button>
        </div>
      </div>

      <div className="relative h-56">
        <CourseCanvas model={model} cp={workout.athlete.CP} fromS={0} toS={model.totalSeconds} riderS={second} labelSize={12} />
        <input
          type="range"
          aria-label="Position on the course"
          aria-valuetext={`${formatTime(second)}, ${here.feature?.name ?? here.sectorName}`}
          min={0}
          max={model.totalSeconds - 1}
          value={Math.floor(second)}
          onChange={(e) => setSecond(Number(e.target.value))}
          className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0 focus-visible:opacity-20"
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-xs tabular-nums">
        <button className="ghost-btn !px-3" aria-label={playing ? "Pause preview" : "Play preview"} onClick={() => {
          if (atEnd) setSecond(0);
          setPlaying(!playing);
        }}>
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>
        <div className="flex gap-1" role="group" aria-label="Preview speed">
          {SPEEDS.map((s) => (
            <button
              key={s}
              aria-pressed={speed === s}
              onClick={() => setSpeed(s)}
              className={`rounded px-2 py-1 ${speed === s ? "bg-[#C5BCA1] text-[#352D27]" : "text-muted-foreground"}`}
            >
              {s}x
            </button>
          ))}
        </div>
        <span data-testid="time">{formatTime(second)}</span>
        <span data-testid="target">{Math.round(sample.targetW)} W</span>
        <span>{(Math.round(sample.gradientPct * 10) / 10 || 0).toFixed(1)}%</span>
        <span>
          km {model.realRaceKm > 0 ? `${Math.floor(sample.realRaceKm)} of ${Math.round(model.realRaceKm)}` : sample.km.toFixed(1)}
        </span>
        <span data-testid="feature" className="font-body text-sm font-semibold">
          {here.feature?.name ?? here.sectorName}
        </span>
      </div>

      <p className="mt-3 min-h-10 font-body text-sm">
        {here.beat && (
          <>
            <strong className="text-[#C5BCA1]">{here.beat.title}: </strong>
            {here.beat.text}
          </>
        )}
      </p>
    </section>
  );
}
