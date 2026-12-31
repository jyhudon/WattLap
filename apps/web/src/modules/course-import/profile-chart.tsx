import { heightAt, lengthKm, type FactCheck } from "@wattlap/course-files";

const W = 700;
const H = 120;
const PAD = 4;

/** Height profile with the course's features marked. Without a measured profile, only their places. */
export function ProfileChart({ result, wrongRows }: { result: FactCheck; wrongRows: Set<number | undefined> }) {
  const { profile, profileStartKm: start, features } = result;
  const total = profile ? lengthKm(profile) - start : result.distanceKm;
  if (!total) return null;
  const x = (km: number) => (Math.min(Math.max(km, 0), total) / total) * W;

  let line = "";
  if (profile) {
    const heights = Array.from({ length: W + 1 }, (_, i) => heightAt(profile, start + (i / W) * total) ?? 0);
    const low = Math.min(...heights);
    const span = Math.max(20, Math.max(...heights) - low);
    line = heights.map((h, i) => `${i} ${(H - PAD - ((h - low) / span) * (H - 3 * PAD)).toFixed(1)}`).join("L");
  }

  return (
    <figure className="shrink-0 font-body text-xs text-muted-foreground">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded bg-background" role="img" aria-label="Course profile">
        {features.map((f, row) => {
          if (f.km === undefined) return null;
          const from = x(f.km);
          return (
            <rect
              key={row}
              x={from}
              y={0}
              width={Math.max(2, x(f.km + (f.lengthKm ?? 0)) - from)}
              height={H}
              fill={wrongRows.has(row) ? "#FFB4A2" : "#C5BCA1"}
              opacity={0.45}
            >
              <title>{f.name}</title>
            </rect>
          );
        })}
        {line && <path d={`M${line}`} fill="none" stroke="#F1F5F9" strokeWidth={1.5} />}
      </svg>
      <figcaption className="mt-1 flex justify-between gap-4">
        <span>0 km</span>
        <span>
          {profile
            ? `Measured heights${result.profileSource?.note ? `: ${result.profileSource.note}` : ""}`
            : "No measured heights. The bands show where the file puts each feature."}
        </span>
        <span>{total.toFixed(1)} km</span>
      </figcaption>
    </figure>
  );
}
