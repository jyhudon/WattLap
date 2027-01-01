/** Every reading of the last ride, to find out what went wrong. Kept until the next ride or a reload. */
export const rideLog: Array<Record<string, unknown>> = [];

export function startLog(): void {
  rideLog.length = 0;
}

export function saveRideLog(): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([rideLog.map((l) => JSON.stringify(l)).join("\n")], { type: "text/plain" }));
  link.download = `wattlap-zwift-ride-${new Date().toISOString().slice(0, 16).replace(":", "")}.txt`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
