"use client";

import { useMemo, useState } from "react";
import { Bike } from "lucide-react";
import { generateRouteWorkout, type Level, type RouteCourse } from "@wattlap/zwift-routes";
import { XSSDonut } from "@/components/xss-donut";
import { getZoneColor } from "@/lib/constants";
import { RideGuide } from "./ride-guide";
import { rideLog, saveRideLog } from "./ride-log";
import { RouteCanvas } from "./route-canvas";
import type { ZwiftWorkoutRequest } from "./use-zwift-setup";
import { canCapture, ZwiftWindow } from "./zwift-window";

interface ZwiftRoutePageProps {
  course: RouteCourse & { id: string; world?: string };
  /** The workout to show. Null until the rider generates one. */
  request: ZwiftWorkoutRequest | null;
}

const BIKE_KG = 8;

const LEVEL_NAMES: Record<Level, string> = { L1: "Endurance", L2: "Race Prep", L3: "Full Gas" };

const time = (s: number) => {
  const minutes = Math.round(s / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
};

export default function ZwiftRoutePage({ course, request }: ZwiftRoutePageProps) {
  const [ride, setRide] = useState<{ source?: ZwiftWindow }>();
  const [message, setMessage] = useState("");

  const { workout, error } = useMemo(() => {
    if (!request) return {};
    const { athlete, level, laps, seed, riderKg } = request;
    try {
      return { workout: generateRouteWorkout(course, { athlete, level, laps, seed, systemWeightKg: riderKg + BIKE_KG }) };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [course, request]);

  const start = async () => {
    setMessage("");
    if (!canCapture()) return setMessage("Please open WattLap in Google Chrome. This browser can't read a window.");
    const source = new ZwiftWindow();
    try {
      await source.start();
      setRide({ source });
    } catch (e) {
      const denied = e instanceof DOMException && e.name === "NotAllowedError";
      setMessage(
        denied
          ? "No window was shared. If Chrome didn't let you choose one, allow Chrome under System Settings, Privacy & Security, Screen Recording."
          : `Chrome couldn't share the window: ${(e as Error).message}`,
      );
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <section className="rounded border border-border bg-card p-5 card-glow">
        <h2 className="font-heading text-2xl font-bold">{course.name}</h2>
        <p className="font-body text-[#C9C1AA]">
          {course.world && `${course.world}. `}
          {request
            ? `The whole route${request.laps > 1 ? `, ${request.laps} laps` : ""}, at ${LEVEL_NAMES[request.level]} level. Ride it in Zwift in free ride mode, and WattLap shows your target for each place on the road.`
            : "Press Generate Workout to make the workout for the whole route."}
        </p>
        {error && <p className="mt-2 font-body text-sm text-destructive-text">{error}</p>}
      </section>

      {workout && request && (
        <>
          <section className="rounded border border-border bg-card p-5 card-glow">
            <dl className="flex flex-wrap gap-x-8 gap-y-3">
              {(
                [
                  ["Distance", `${workout.km.toFixed(1)} km`],
                  ["Climbing", `${Math.round(workout.climbedM)} m`],
                  ["Time, estimated", time(workout.seconds)],
                  ["XSS, estimated", String(Math.round(workout.xss.total))],
                  ["Average power", `${Math.round(workout.avgWatts)} W`],
                ] as const
              ).map(([name, value]) => (
                <div key={name}>
                  <dt className="font-body text-sm text-[#C9C1AA]">{name}</dt>
                  <dd className="font-mono text-2xl font-bold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 h-56">
              <RouteCanvas workout={workout} cp={request.athlete.CP} />
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button className="ghost-btn h-12 !text-base" onClick={start}>
                <Bike className="h-4 w-4" />
                Start the guide
              </button>
              <button className="ghost-btn h-12" onClick={() => setRide({})}>
                See a demo ride
              </button>
              <p className="font-body text-sm text-[#C9C1AA]">First start a new free ride on this route in Zwift. Then start the guide and pick the Zwift window.</p>
            </div>
            {!ride && rideLog.length > 0 && (
              <button className="ghost-btn mt-3" onClick={saveRideLog}>
                Save the log of the last ride
              </button>
            )}
            {message && (
              <p role="alert" className="mt-3 font-body text-sm text-destructive-text">
                {message}
              </p>
            )}
          </section>

          <div className="grid items-start gap-5 lg:grid-cols-2">
            <XSSDonut xss={workout.xss} />
            <section className="rounded border border-border bg-card p-5 card-glow">
              <h3 className="mb-3 font-heading text-sm font-bold uppercase tracking-[0.1em] text-[#C5BCA1]">The whole workout</h3>
              <table className="w-full font-body text-sm tabular-nums">
                <thead className="text-left text-[#C9C1AA]">
                  <tr>
                    <th className="py-1 pr-3 font-normal">From</th>
                    <th className="py-1 pr-3 font-normal">To</th>
                    <th className="py-1 pr-3 font-normal">Target</th>
                    <th className="py-1 font-normal">What</th>
                  </tr>
                </thead>
                <tbody>
                  {workout.steps.map((s) => (
                    <tr key={s.fromKm} className={`border-t border-border/40 ${s.kind === "road" ? "" : "font-bold"}`}>
                      <td className="py-1 pr-3">{s.fromKm.toFixed(1)} km</td>
                      <td className="py-1 pr-3">{s.toKm.toFixed(1)} km</td>
                      <td className="whitespace-nowrap py-1 pr-3">
                        <span aria-hidden className="mr-2 inline-block h-3 w-3 rounded-sm" style={{ background: getZoneColor(s.watts, request.athlete.CP) }} />
                        {s.watts} W
                      </td>
                      <td className="py-1">
                        {s.label}
                        {s.gradePct !== undefined && `, ${s.gradePct}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        </>
      )}

      {ride && workout && request && (
        <RideGuide
          workout={workout}
          athlete={request.athlete}
          source={ride.source}
          onClose={(why) => {
            setRide(undefined);
            setMessage(why ?? "");
          }}
        />
      )}
    </div>
  );
}
