/**
 * Sliding-window limiter, so the app stays under a service's limits on its own (Open Food
 * Facts: 15 product reads and 10 searches per minute) instead of getting blocked.
 */
export function createRateLimiter(limit: number, windowMs: number, now: () => number = Date.now) {
  let stamps: number[] = [];
  return {
    /** Takes a slot and returns 0, or returns how many ms to wait for the next free slot. */
    acquire(): number {
      const t = now();
      stamps = stamps.filter((s) => t - s < windowMs);
      if (stamps.length < limit) {
        stamps.push(t);
        return 0;
      }
      return windowMs - (t - stamps[0]);
    },
  };
}
