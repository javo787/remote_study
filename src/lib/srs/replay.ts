import { SRS } from "./types";

/**
 * The dates the server gives to answers that were given earlier on a student's own device, perhaps with no connection.
 *
 * The device stamps each answer with its estimate of the server's clock. The server believes it only so far:
 * never later than now, never more than `SRS.maxOfflineDays` back (an older answer is dated that far back, so a student
 * who was away for a month still gets the work counted, just not as a month of streak), and never earlier than the answer
 * before it: the list arrives in the order the answers were given, and a clock that stepped back did not change that.
 */
export function replayTimes(claimed: readonly number[], now: number): number[] {
  const floor = now - SRS.maxOfflineDays * 86_400_000;
  let previous = floor;
  return claimed.map((time) => {
    const at = Math.min(now, Math.max(previous, Number.isFinite(time) ? time : now));
    previous = at;
    return Math.round(at);
  });
}
