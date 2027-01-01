/** The live race as a picture: who rides where, and one sentence about it. */
import type { RaceEvent, RaceNow } from "./live-race.js";

export interface RaceGroup {
  id: "break" | "front" | "you" | "chase";
  name: string;
  riders: number;
  /** Seconds to you, above zero when it rides ahead of you */
  aheadS: number;
}

export interface RaceLine {
  headline: string;
  detail: string;
  /** From the back of the race to the front */
  groups: RaceGroup[];
  /** Good for you, bad for you, or neither */
  mood: 1 | 0 | -1;
}

const BUNCH = 40;
const ENDINGS: Partial<Record<RaceEvent, [string, RaceLine["mood"]]>> = {
  win_alone: ["You win, all alone!", 1],
  win_sprint: ["You win the sprint!", 1],
  second_place: ["Second place", 1],
  third_place: ["Third place", 1],
  behind_finish: ["The front group was too strong today", -1],
  break_wins: ["The break stayed away", -1],
};
const you = (name: string, riders: number): RaceGroup => ({ id: "you", name, riders, aheadS: 0 });
const inText = (rival: string) => rival.replace(/^The/, "the");

export function raceLine({ phase, aheadS, leadS, trend, groupSize, breakSize, rival, second, result }: RaceNow): RaceLine {
  const rivals = second ? `${rival} and ${inText(second)}` : rival;
  const moving = (closer: string, away: string, same: string) => (trend < 0 ? closer : trend > 0 ? away : same);
  switch (phase) {
    case "bunch":
      return { headline: "All together", detail: `${rivals} ${second ? "are" : "is"} here too`, groups: [you("You, in the bunch", BUNCH)], mood: 0 };
    case "break":
      return {
        headline: `${breakSize} riders in front`,
        detail: moving("You are closing the gap", "The gap is growing", "The gap is steady"),
        groups: [you("You, in the bunch", BUNCH), { id: "break", name: "The break", riders: breakSize, aheadS }],
        mood: trend < 0 ? 1 : trend > 0 ? -1 : 0,
      };
    case "group":
      return { headline: `You are in front, ${groupSize} riders left`, detail: `${rivals} ${second ? "are" : "is"} still with you`, groups: [you("You, in the front group", groupSize)], mood: 1 };
    case "behind":
      return {
        headline: "You are behind the front group",
        detail: moving("You are coming back", "They are riding away", "The gap is steady"),
        groups: [you("You", 1), { id: "front", name: `${rival}'s group`, riders: Math.max(2, groupSize - 1), aheadS }],
        mood: trend < 0 ? 0 : -1,
      };
    case "away":
      return {
        headline: "You are alone in front",
        detail: moving("They are coming closer", "Your lead is growing", "Your lead is steady"),
        groups: [{ id: "chase", name: `${rival}'s group`, riders: Math.max(2, groupSize - 1), aheadS: -leadS }, you("You", 1)],
        mood: trend < 0 ? -1 : 1,
      };
    case "finished": {
      const [headline, mood] = ENDINGS[result!] ?? ["The race is over", 0];
      return { headline, detail: "The finish", groups: [you("You", 1)], mood };
    }
  }
}
