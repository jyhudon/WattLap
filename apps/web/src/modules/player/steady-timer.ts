/**
 * Calls back at a steady pace, also when Zwift covers the browser window. Browsers slow
 * down the timers of a hidden page, but not those of a worker.
 */
export function steadyTimer(everyMs: number, callback: () => void): () => void {
  const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${everyMs})`], { type: "text/javascript" }));
  const worker = new Worker(url);
  worker.onmessage = callback;
  return () => {
    worker.terminate();
    URL.revokeObjectURL(url);
  };
}
