/** What the radio said on earlier rides, so that the next ride starts with something else. */
const KEY = "wattlap_radio_heard";
/** About four long rides */
const KEEP = 800;

export function heardBefore(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Takes `used` out of the radio, so that nothing is counted twice */
export function rememberHeard(used: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...heardBefore(), ...used.splice(0)].slice(-KEEP)));
  } catch {
    // Storage blocked: the next ride may repeat some lines
  }
}
