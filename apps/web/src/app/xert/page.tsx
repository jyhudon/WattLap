"use client";

import { useEffect, useMemo, useState } from "react";
import type { WattLapSignature } from "@wattlap/xert-adapter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { generateZWO } from "@/lib/export-zwo";
import {
  generateWorkout,
  getAvailableRaces,
  type AvailableRace,
} from "@/lib/workout-generator";

type Difficulty = "L1" | "L2" | "L3";

export default function XertSpikePage() {
  const [clientKey, setClientKey] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [signature, setSignature] = useState<WattLapSignature | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isFetching, setIsFetching] = useState(false);

  const [races, setRaces] = useState<AvailableRace[]>([]);
  const [raceId, setRaceId] = useState("tour-of-flanders");
  const [difficulty, setDifficulty] = useState<Difficulty>("L2");
  const [durationMin, setDurationMin] = useState(90);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isPushing, setIsPushing] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [actionResult, setActionResult] = useState<string | null>(null);

  useEffect(() => {
    setRaces(getAvailableRaces());
  }, []);

  const selectedRace = useMemo(
    () => races.find((r) => r.id === raceId),
    [races, raceId],
  );

  useEffect(() => {
    if (!selectedRace) return;
    const [min, max] = selectedRace.durationRange;
    if (durationMin < min || durationMin > max) {
      setDurationMin(Math.round((min + max) / 2));
    }
  }, [selectedRace, durationMin]);

  async function handleFetchSignature() {
    setFetchError(null);
    setSignature(null);
    setIsFetching(true);
    try {
      const response = await fetch("/api/xert/signature", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientKey, clientSecret }),
      });
      const data = await response.json();
      if (!response.ok) {
        setFetchError(
          data.error ??
            `Xert returned ${response.status}${
              data.xertStatus ? ` (upstream ${data.xertStatus})` : ""
            }`,
        );
        return;
      }
      setSignature(data.signature as WattLapSignature);
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setIsFetching(false);
    }
  }

  function buildWorkoutMeta() {
    if (!signature || !selectedRace) return null;
    const output = generateWorkout({
      name: signature.name || "Xert athlete",
      PP: signature.PP,
      HIE: signature.HIE,
      CP: signature.CP,
      raceId,
      difficulty,
      durationMin,
    });
    const stamp = formatStamp(new Date());
    const workoutName =
      `WattLap · ${selectedRace.name} · ${difficulty} · ${durationMin}min · ${stamp}`.slice(
        0,
        100,
      );
    const zwoXml = generateZWO(output.result.timeline, signature.CP, workoutName);
    return { output, workoutName, zwoXml, stamp };
  }

  function handleDownload() {
    setGenerateError(null);
    setActionResult(null);
    setIsGenerating(true);
    try {
      const meta = buildWorkoutMeta();
      if (!meta) return;
      const slug = `${raceId}-${difficulty}-${durationMin}min-${meta.stamp.replace(/[^\w-]/g, "-")}`;
      const blob = new Blob([meta.zwoXml], { type: "application/xml" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `wattlap-${slug}.zwo`;
      a.click();
      URL.revokeObjectURL(url);
      setActionResult(`Downloaded "${meta.workoutName}"`);
    } catch (err) {
      setGenerateError(err instanceof Error ? err.message : "Generation failed");
    } finally {
      setIsGenerating(false);
    }
  }

  async function handlePush() {
    setGenerateError(null);
    setActionResult(null);
    setIsPushing(true);
    try {
      const meta = buildWorkoutMeta();
      if (!meta) return;
      const response = await fetch("/api/xert/push-workout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientKey,
          clientSecret,
          zwo: meta.zwoXml,
          name: meta.workoutName,
          idempotencyKey: `wattlap-${meta.workoutName}`,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (data.xertStatus === 403) {
          setGenerateError(
            "Xert 403 insufficient_scope. Personal keys (xk_/xs_) can read your signature but can't push workouts — only partner-OAuth apps with plan:write can. Use Download .zwo and import via Xert → Workouts for now.",
          );
        } else {
          setGenerateError(
            data.error ??
              `Xert returned ${response.status}${
                data.xertStatus ? ` (upstream ${data.xertStatus})` : ""
              }`,
          );
        }
        return;
      }
      const w = data.workout ?? {};
      const bits = [`Pushed "${meta.workoutName}"`];
      if (w.path) bits.push(`path: ${w.path}`);
      if (typeof w.intervals_not_imported === "number" && w.intervals_not_imported > 0) {
        bits.push(`${w.intervals_not_imported} intervals skipped`);
      }
      setActionResult(bits.join(" · "));
    } catch (err) {
      setGenerateError(err instanceof Error ? err.message : "Push failed");
    } finally {
      setIsPushing(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 p-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">WattLap × Xert (spike)</h1>
        <p className="text-sm text-muted-foreground">
          Personal-key flow: paste your Xert <code>xk_</code> / <code>xs_</code>{" "}
          pair, we fetch your signature, you pick a race, and we hand you a
          ZWO file to import into Xert manually.
        </p>
      </header>

      <section className="flex flex-col gap-3 rounded-md border p-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          1 · Xert credentials
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="xert-key">Client key</Label>
            <Input
              id="xert-key"
              placeholder="xk_…"
              autoComplete="off"
              spellCheck={false}
              value={clientKey}
              onChange={(e) => setClientKey(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="xert-secret">Client secret</Label>
            <Input
              id="xert-secret"
              type="password"
              placeholder="xs_…"
              autoComplete="off"
              spellCheck={false}
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
            />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Button
            onClick={handleFetchSignature}
            disabled={!clientKey || !clientSecret || isFetching}
          >
            {isFetching ? "Fetching…" : "Fetch signature"}
          </Button>
          {fetchError && (
            <span className="text-sm text-red-600">{fetchError}</span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Credentials are sent to this server once per fetch; nothing is
          persisted. Token lives in memory only for the duration of the
          request.
        </p>
      </section>

      {signature && (
        <section className="flex flex-col gap-3 rounded-md border p-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            2 · Signature
          </h2>
          <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <SigField label="Athlete" value={signature.name || "—"} />
            <SigField label="CP (ftp)" value={`${signature.CP.toFixed(1)} W`} />
            <SigField label="HIE" value={`${signature.HIE.toFixed(1)} kJ`} />
            <SigField label="PP" value={`${signature.PP.toFixed(1)} W`} />
          </dl>
        </section>
      )}

      {signature && (
        <section className="flex flex-col gap-3 rounded-md border p-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            3 · Workout
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="race">Race</Label>
              <select
                id="race"
                className="rounded-md border bg-background px-2 py-1 text-sm"
                value={raceId}
                onChange={(e) => setRaceId(e.target.value)}
              >
                {races.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="difficulty">Difficulty</Label>
              <select
                id="difficulty"
                className="rounded-md border bg-background px-2 py-1 text-sm"
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as Difficulty)}
              >
                <option value="L1">L1 · endurance</option>
                <option value="L2">L2 · race prep</option>
                <option value="L3">L3 · full gas</option>
              </select>
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label htmlFor="duration">
                Duration · {durationMin} min
                {selectedRace &&
                  ` (range ${selectedRace.durationRange[0]}–${selectedRace.durationRange[1]})`}
              </Label>
              <input
                id="duration"
                type="range"
                min={selectedRace?.durationRange[0] ?? 30}
                max={selectedRace?.durationRange[1] ?? 180}
                step={5}
                value={durationMin}
                onChange={(e) => setDurationMin(Number(e.target.value))}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              onClick={handleDownload}
              disabled={isGenerating || isPushing}
            >
              {isGenerating ? "Generating…" : "Download .zwo"}
            </Button>
            <Button
              variant="outline"
              onClick={handlePush}
              disabled={isPushing || isGenerating}
              title="Requires partner-OAuth app (plan:write scope). Personal keys get 403."
            >
              {isPushing ? "Pushing to Xert…" : "Push to Xert (partner only)"}
            </Button>
          </div>
          {actionResult && (
            <p className="text-sm text-muted-foreground">{actionResult}</p>
          )}
          {generateError && (
            <p className="text-sm text-red-600">{generateError}</p>
          )}
          <p className="text-xs text-muted-foreground">
            Workouts are named{" "}
            <code>WattLap · race · level · duration · timestamp</code> so Xert
            shows a distinct entry per generation. Push currently 403s with
            personal keys — Xert gates <code>workouts/import</code> behind the{" "}
            <code>plan:write</code> scope, which only partner-OAuth apps get.
            Use Download and import via Xert → Workouts until WattLap is
            registered as a partner app.
          </p>
        </section>
      )}
    </div>
  );
}

function formatStamp(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  );
}

function SigField({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className="font-mono text-sm">{value}</dd>
    </div>
  );
}
