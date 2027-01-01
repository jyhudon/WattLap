import { raceLine, type EffortAhead, type RaceGroup, type RaceNow } from "@wattlap/zwift-routes";
import { getZoneColor } from "@/lib/constants";

/** Gaps are drawn on a scale that gives small ones more room. This one fills the line. */
const LONGEST_S = 240;
const MOST_DOTS = 6;
const APPROACH_S = 300;
const MOODS = { [1]: "#8FB088", [0]: "#C9C1AA", [-1]: "#E0913A" } as const;

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;

/** An estimate, so it gets exact only near the end */
function countdown(s: number): string {
  if (s >= 120) return `${Math.round(s / 60)} min`;
  return clock(s > 20 ? Math.round(s / 5) * 5 : Math.ceil(s));
}

/** Place on the line. You stay where you are and the others move. `clear` keeps two groups of dots apart. */
function place(group: RaceGroup, groups: RaceGroup[], clear: number): string {
  const others = groups.find((g) => g.id !== "you");
  const mine = !others ? 50 : others.aheadS > 0 ? 24 : 78;
  if (group.id === "you") return `${mine}%`;
  const side = group.aheadS < 0 ? -1 : 1;
  const reach = Math.sqrt(Math.min(LONGEST_S, Math.abs(group.aheadS)) / LONGEST_S);
  return `calc(${mine + side * reach * 46}% + ${side * clear}px)`;
}

/** The race on one line, riding to the right. Also in the small window over Zwift. */
export function RaceLineView({ race, small }: { race: RaceNow; small?: boolean }) {
  const { headline, detail, groups, mood } = raceLine(race);
  return (
    <section aria-label="Race situation" className={small ? "px-4 pb-2" : "px-6 py-4"}>
      <p className={`font-heading font-bold ${small ? "text-base" : "text-2xl"}`}>{headline}</p>
      <p className={`font-body ${small ? "truncate text-sm" : "text-lg"}`} style={{ color: MOODS[mood] }}>
        {detail}
      </p>
      <div aria-hidden className={`relative ${small ? "h-[74px]" : "h-[124px]"}`}>
        <div className="absolute inset-x-0 top-1/2 h-0.5 bg-[#C5BCA1]/40" />
        <div className="absolute right-0 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rotate-45 border-r-2 border-t-2 border-[#C5BCA1]/60" />
        {groups.map((g) => {
          const mine = g.id === "you";
          const size = small ? 10 : 16;
          return (
            <div
              key={g.id}
              className="absolute top-1/2 transition-[left] duration-1000 ease-linear motion-reduce:transition-none"
              style={{ left: place(g, groups, small ? 48 : 80) }}
            >
              <div className="absolute flex -translate-x-1/2 -translate-y-1/2">
                {Array.from({ length: Math.min(MOST_DOTS, g.riders) }, (_, i, all = Math.min(MOST_DOTS, g.riders)) => {
                  const me = mine && i === all - 1;
                  return (
                    <span
                      key={i}
                      className="shrink-0 rounded-full border-2 border-card"
                      style={{ width: size * (me ? 1.5 : 1), height: size * (me ? 1.5 : 1), alignSelf: "center", marginLeft: i ? -size * 0.25 : 0, background: me ? "#FFFFFF" : mine ? "#8B7355" : "#E0913A" }}
                    />
                  );
                })}
              </div>
              <p
                className={`absolute -translate-x-1/2 whitespace-nowrap text-center font-body ${small ? "text-sm" : "text-lg"} ${mine ? (small ? "top-3" : "top-5") : small ? "bottom-3" : "bottom-5"}`}
              >
                {g.name}
                {!mine && <span className="ml-2 font-mono font-bold tabular-nums">{`${g.aheadS < 0 ? "-" : "+"}${clock(Math.round(Math.abs(g.aheadS)))}`}</span>}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** What is left above threshold: it drains in hard efforts and fills again when you ease */
export function ReserveTank({ reserve, cp, small }: { reserve: number; cp: number; small?: boolean }) {
  const percent = Math.round(reserve * 100);
  const [word, color] = percent < 25 ? ["Almost empty", "#C8391A"] : percent < 55 ? ["Half full", "#D4A30C"] : percent < 90 ? ["Good", "#5A7256"] : ["Full", "#5A7256"];
  const bar = (
    <div role="meter" aria-label="Your reserve" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className={`relative w-full overflow-hidden rounded border-2 border-[#C5BCA1]/70 bg-black/40 ${small ? "h-4" : "h-12"}`}>
      <div className="h-full transition-[width] duration-1000 ease-linear motion-reduce:transition-none" style={{ width: `${percent}%`, background: color }} />
    </div>
  );
  if (small)
    return (
      <div className="flex items-center gap-3 px-4 pb-3 font-body text-sm">
        Reserve {bar}
        <span className="font-mono font-bold tabular-nums">{percent}%</span>
      </div>
    );
  return (
    <section className="flex flex-1 flex-col justify-between gap-2 px-6 py-4">
      <div className="flex items-baseline justify-between">
        <h3 className="font-heading text-sm font-bold uppercase tracking-[0.1em] text-[#C5BCA1]">Your reserve</h3>
        <p className="font-body text-lg">{word}</p>
      </div>
      <p className="font-mono text-4xl font-bold tabular-nums">{percent}%</p>
      {bar}
      <p className="font-body text-base text-[#C9C1AA]">Drains above {Math.round(cp)} W, fills below</p>
    </section>
  );
}

export function EffortCountdown({ effort, target, cp, waiting }: { effort?: EffortAhead; target: number; cp: number; waiting?: boolean }) {
  const title = !effort ? "Next effort" : effort.active ? "This effort ends in" : "Next effort in";
  const watts = effort && (effort.active ? target : effort.step.watts);
  // Fills up while you ride the effort, and before it in the last minutes
  const done = effort ? 1 - Math.min(1, effort.inS / (effort.active ? Math.max(1, effort.step.seconds) : APPROACH_S)) : 0;
  return (
    <section className="flex flex-1 flex-col justify-between gap-2 px-6 py-4">
      <div className="flex items-baseline justify-between">
        <h3 className="font-heading text-sm font-bold uppercase tracking-[0.1em] text-[#C5BCA1]">{title}</h3>
        <p className="font-body text-lg">{watts && `${watts} W`}</p>
      </div>
      <p className="font-mono text-4xl font-bold tabular-nums">{effort ? countdown(effort.inS) : waiting ? "--:--" : "All done"}</p>
      <div aria-hidden className="h-12 overflow-hidden rounded border-2 border-[#C5BCA1]/70 bg-black/40">
        {effort && watts && <div className="h-full" style={{ width: `${done * 100}%`, background: getZoneColor(watts, cp), opacity: effort.active ? 1 : 0.45 }} />}
      </div>
      <p className="font-body text-base">
        {effort ? `${effort.step.label}${effort.active ? "" : `, for ${effort.step.seconds < 90 ? `${Math.round(effort.step.seconds / 5) * 5} s` : `${Math.round(effort.step.seconds / 60)} min`}`}` : waiting ? "" : "Ride on to the finish"}
      </p>
    </section>
  );
}
