/**
 * Formatting utilities for WattLap UI.
 */

/**
 * Format seconds into m:ss or h:mm:ss.
 */
export function formatTime(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Format seconds into mm:ss for chart axis.
 */
export function formatChartTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Format a number with 1 decimal place.
 */
export function formatDecimal(value: number, decimals = 1): string {
  return value.toFixed(decimals);
}

/**
 * Format watts with "W" suffix.
 */
export function formatWatts(watts: number): string {
  return `${Math.round(watts)}W`;
}
