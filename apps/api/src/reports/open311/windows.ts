import type { TimeWindow } from "./types.js";

const millisecondsPerDay = 24 * 60 * 60 * 1000;

/**
 * Splits a range into consecutive windows of at most maximumDays days.
 * The Köln backend times out on large ranges, so no query asks for more.
 */
export function splitIntoWindows(range: TimeWindow, maximumDays: number): TimeWindow[] {
  if (!(range.end > range.start)) {
    throw new Error("The range must end after it starts");
  }
  if (!(maximumDays > 0 && maximumDays <= 7)) {
    throw new Error("A window is between 0 and 7 days long");
  }

  const windowLength = maximumDays * millisecondsPerDay;
  const windows: TimeWindow[] = [];
  for (let start = range.start.getTime(); start < range.end.getTime(); start += windowLength) {
    windows.push({
      start: new Date(start),
      end: new Date(Math.min(start + windowLength, range.end.getTime())),
    });
  }
  return windows;
}

/** Two halves of a window; used when a window hits the page cap. */
export function halveWindow(window: TimeWindow): [TimeWindow, TimeWindow] {
  const middle = new Date((window.start.getTime() + window.end.getTime()) / 2);
  return [
    { start: window.start, end: middle },
    { start: middle, end: window.end },
  ];
}

export function windowLengthMilliseconds(window: TimeWindow): number {
  return window.end.getTime() - window.start.getTime();
}
