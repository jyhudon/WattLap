/**
 * Step 3: Apply Intensity Hints
 *
 * Assigns IF ranges to each course event based on:
 *   1. Difficulty overlay climb_intensity settings
 *   2. Terrain character (punchy vs sustained vs grinder)
 *
 * Source: Spec Section 9, Step 3 — Apply Intensity Hints
 */
import type { CourseEvent, DifficultyOverlay } from "../types/index.js";

/**
 * Apply intensity hints to all events using the difficulty overlay.
 *
 * Character mapping:
 *  - "punchy" / "explosive" → punchy_if_range
 *  - "sustained" / "grinder" → sustained_if_range
 *  - "mixed" / default → average of punchy and sustained
 *
 * Result is clamped to max_if_allowed.
 */
export function applyIntensityHints(
  events: CourseEvent[],
  difficulty: DifficultyOverlay,
): CourseEvent[] {
  const settings = difficulty.climb_intensity;

  return events.map((event) => {
    let baseRange: [number, number];

    switch (event.character) {
      case "punchy":
      case "explosive":
        baseRange = [...settings.punchy_if_range];
        break;
      case "sustained":
      case "grinder":
        baseRange = [...settings.sustained_if_range];
        break;
      case "mixed":
      default: {
        const [pMin, pMax] = settings.punchy_if_range;
        const [sMin, sMax] = settings.sustained_if_range;
        baseRange = [(pMin + sMin) / 2, (pMax + sMax) / 2];
        break;
      }
    }

    // Clamp max to max_if_allowed
    const ifMax = Math.min(baseRange[1], settings.max_if_allowed);

    return {
      ...event,
      intensity_range: [baseRange[0], ifMax] as [number, number],
    };
  });
}
