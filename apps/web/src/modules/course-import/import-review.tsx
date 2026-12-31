"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, CircleAlert, CircleHelp, TriangleAlert } from "lucide-react";
import {
  factCheck,
  profileFromGpx,
  type CheckedFeature,
  type CourseFile,
  type FactCheck,
} from "@wattlap/course-files";
import { prepareForSaving } from "@/lib/saved-courses";
import { ProfileChart } from "./profile-chart";

interface ImportReviewProps {
  file: CourseFile;
  onSave: (file: CourseFile) => void;
  onCancel: () => void;
}

/** Shows what is in a course file and what doesn't match, before it is saved. */
export function ImportReview({ file: uploaded, onSave, onCancel }: ImportReviewProps) {
  const [file, setFile] = useState(uploaded);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const gpxRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    dialogRef.current?.showModal();
    // Start reading at the top instead of at the first link
    titleRef.current?.focus();
  }, []);

  const result = useMemo(() => factCheck(file), [file]);
  const prepared = useMemo(() => prepareForSaving(file), [file]);
  const wrong = result.findings.filter((f) => f.level === "wrong");
  const look = result.findings.filter((f) => f.level === "look");
  const wrongRows = new Set(wrong.map((f) => f.row));

  const addGpx = async (input: HTMLInputElement) => {
    const gpx = input.files?.[0];
    if (!gpx || file.type !== "race") return;
    setError(null);
    try {
      const profile = profileFromGpx(await gpx.text());
      const measured = {
        ...file.course.measured,
        profile: { ...profile, source: { kind: "gpx", note: gpx.name } },
      };
      setFile({ ...file, course: { ...file.course, measured } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "This GPX file could not be read.");
    }
    input.value = "";
  };

  const save = () => {
    try {
      onSave(prepared.file);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The course could not be saved.");
    }
  };

  const facts = [
    file.type === "race" ? (file.course.is_lap ? "Real race, one lap" : "Real race") : `Zwift route in ${file.course.world}`,
    result.distanceKm && `${result.distanceKm.toFixed(1)} km`,
    result.elevationM && `${Math.round(result.elevationM)} m of climbing`,
  ].filter(Boolean);

  return (
    <dialog
      ref={dialogRef}
      onClose={onCancel}
      aria-labelledby="import-title"
      className="m-auto max-h-[90vh] w-[min(760px,94vw)] flex-col rounded border border-border bg-card p-0 text-foreground backdrop:bg-black/60 open:flex"
    >
      <div className="flex flex-col gap-4 overflow-y-auto p-5">
        <div>
          <h2 ref={titleRef} tabIndex={-1} id="import-title" className="outline-none font-heading text-lg font-bold">{prepared.file.name}</h2>
          <p className="font-body text-sm text-muted-foreground">{facts.join(", ")}</p>
        </div>

        <Verdict result={result} wrongCount={wrong.length} />

        <ProfileChart result={result} wrongRows={wrongRows} />

        {[...wrong, ...look].length > 0 && (
          <ul className="flex flex-col gap-1.5 font-body text-sm">
            {[...wrong, ...look].map((f, i) => (
              <li key={i} className="flex gap-2">
                {f.level === "wrong" ? (
                  <TriangleAlert aria-label="Problem" className="mt-0.5 h-4 w-4 shrink-0 text-destructive-text" />
                ) : (
                  <CircleAlert aria-label="Worth a look" className="mt-0.5 h-4 w-4 shrink-0 text-[#D4A206]" />
                )}
                {f.text}
              </li>
            ))}
          </ul>
        )}

        {result.features.length > 0 && <FeatureTable features={result.features} wrongRows={wrongRows} />}

        {file.type === "race" && (
          <div className="font-body text-sm text-muted-foreground">
            <button type="button" onClick={() => gpxRef.current?.click()} className="text-[#C5BCA1] underline underline-offset-2">
              {result.profile ? "Compare with another GPX file" : "Compare with a GPX file of the course"}
            </button>
            <input
              ref={gpxRef}
              type="file"
              accept=".gpx"
              className="hidden"
              onChange={(e) => void addGpx(e.currentTarget)}
            />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-4 border-t border-border p-4">
        <p role="status" className="mr-auto font-body text-xs text-muted-foreground">
          {error ? (
            <span className="text-destructive-text">{error}</span>
          ) : prepared.replaces ? (
            "This replaces the course you saved under this name."
          ) : (
            "The course is kept in this browser until you delete it."
          )}
        </p>
        <button type="button" onClick={() => dialogRef.current?.close()} className="font-body text-sm text-muted-foreground hover:text-foreground">
          Cancel
        </button>
        <button type="button" onClick={save} className="ghost-btn h-10">
          {wrong.length > 0 ? "Save anyway" : "Save course"}
        </button>
      </div>
    </dialog>
  );
}

function Verdict({ result, wrongCount }: { result: FactCheck; wrongCount: number }) {
  const compared = result.features.filter((f) => f.evidence !== "none").length;
  const total = result.features.length;
  // A Zwift file is its own measured profile, with or without named climbs
  const hasData = compared > 0 || (total === 0 && result.profile !== undefined);

  let title: string;
  let detail: string;
  let tone: string;
  if (wrongCount > 0) {
    title = wrongCount === 1 ? "1 problem found" : `${wrongCount} problems found`;
    detail = "Ask Claude to correct the file, or save it as it is.";
    tone = "border-[#FFB4A2]";
  } else if (!hasData) {
    title = "Not checked against real data";
    detail = "The file has no measured profile or source list, so a wrong course would not show here.";
    tone = "border-[#D4A206]";
  } else {
    title = compared === total ? "The course matches its data" : `${compared} of ${total} features match the data`;
    detail = compared === total ? "" : "The others could not be compared.";
    tone = "border-[#8FB08A]";
  }
  return (
    <div className={`rounded border-l-4 bg-background px-3 py-2 font-body text-sm ${tone}`}>
      <p className="font-semibold">{title}</p>
      {detail && <p className="text-muted-foreground">{detail}</p>}
    </div>
  );
}

const number = (n: number | undefined, digits = 1): string => (n === undefined ? "" : n.toFixed(digits));

function FeatureTable({ features, wrongRows }: { features: CheckedFeature[]; wrongRows: Set<number | undefined> }) {
  return (
    <table className="w-full text-left font-body text-sm tabular-nums">
      <thead className="text-xs text-muted-foreground">
        <tr>
          <th className="py-1 pr-3 font-normal">Feature</th>
          <th className="py-1 pr-3 text-right font-normal">At km</th>
          <th className="py-1 pr-3 text-right font-normal">Length, km</th>
          <th className="py-1 pr-3 text-right font-normal">Gradient, %</th>
          <th className="py-1 font-normal">Real data</th>
        </tr>
      </thead>
      <tbody>
        {features.map((f, row) => (
          <tr key={row} className="border-t border-border/40">
            <td className="py-1 pr-3">{f.name}</td>
            <td className="py-1 pr-3 text-right">{number(f.km)}</td>
            <td className="py-1 pr-3 text-right">{number(f.lengthKm)}</td>
            <td className="py-1 pr-3 text-right">{number(f.gradientPct)}</td>
            <td className="py-1">
              <Compared feature={f} wrong={wrongRows.has(row)} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Compared({ feature, wrong }: { feature: CheckedFeature; wrong: boolean }) {
  const [Icon, text, tone] = wrong
    ? [TriangleAlert, feature.measured ?? "Does not match", "text-destructive-text"]
    : feature.evidence === "none"
      ? [CircleHelp, "Not compared", "text-muted-foreground"]
      : [Check, feature.measured ?? "Matches", "text-[#A9C7A4]"];
  const label = (
    <span className={`flex items-center gap-1.5 ${tone}`}>
      <Icon aria-hidden className="h-3.5 w-3.5 shrink-0" />
      {text}
    </span>
  );
  return feature.source?.startsWith("https://") ? (
    <a href={feature.source} target="_blank" rel="noreferrer" title={feature.source} className="hover:underline">
      {label}
    </a>
  ) : (
    label
  );
}
