// Automatic Calendar-Month Epoch Calculation (Zero Manual Maintenance)
// Anchored to 2026-11-01T00:00:00Z (Epoch 1 Genesis).
// Each 1-indexed UTC calendar month represents a distinct operational Epoch.

export interface EpochInfo {
  epochNumber: number;
  epochLabel: string;
  nextEpochNumber: number;
  nextEpochLabel: string;
  daysInEpoch: number;
  currentDayOfEpoch: number;
  secondsRemainingInEpoch: number;
  startOfEpoch: Date;
  endOfEpoch: Date;
  monthKey: string; // e.g. "2026-11"
  monthName: string; // e.g. "November 2026"
  monthShort: string; // e.g. "Nov"
  isLive: boolean;
  status: "archived" | "active" | "upcoming";
}

/**
 * Calculates calendar-month epoch metrics anchored to 2026-11-01T00:00:00Z (Epoch 1).
 * Transitions occur automatically at 00:00:00 UTC on the 1st of every month.
 */
export function getEpochInfo(inputDate: Date | string | number = new Date()): EpochInfo {
  const date = typeof inputDate === "object" ? inputDate : new Date(inputDate);
  const nowUtc = new Date();

  const utcYear = date.getUTCFullYear();
  const utcMonth = date.getUTCMonth(); // 0 = Jan ... 10 = Nov, 11 = Dec

  // Anchored at Nov 2026: (2026-2026)*12 + (10 - 10) + 1 = 1
  let epochNumber = (utcYear - 2026) * 12 + (utcMonth - 10) + 1;
  if (epochNumber < 1) epochNumber = 1;

  const epochLabel = `Epoch ${epochNumber}`;
  const nextEpochNumber = epochNumber + 1;
  const nextEpochLabel = `Epoch ${nextEpochNumber}`;

  // Days in current UTC month: date at day 0 of next month returns last day of current
  const daysInEpoch = new Date(Date.UTC(utcYear, utcMonth + 1, 0)).getUTCDate();
  const currentDayOfEpoch = date.getUTCDate();

  // Epoch boundaries in UTC
  const startOfEpoch = new Date(Date.UTC(utcYear, utcMonth, 1, 0, 0, 0));
  const endOfEpoch = new Date(Date.UTC(utcYear, utcMonth + 1, 1, 0, 0, 0));

  // Seconds remaining until next epoch begins (00:00 UTC on the 1st of next month)
  const msRemaining = Math.max(0, endOfEpoch.getTime() - nowUtc.getTime());
  const secondsRemainingInEpoch = Math.floor(msRemaining / 1000);

  // Status relative to current wall-clock UTC time
  const currentUtcEpoch = (nowUtc.getUTCFullYear() - 2026) * 12 + (nowUtc.getUTCMonth() - 10) + 1;
  let status: "archived" | "active" | "upcoming" = "active";
  if (epochNumber < currentUtcEpoch) {
    status = "archived";
  } else if (epochNumber > currentUtcEpoch) {
    status = "upcoming";
  }

  const monthKey = `${utcYear}-${String(utcMonth + 1).padStart(2, "0")}`;
  const monthName = date.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const monthShort = date.toLocaleString("en-US", { month: "short", timeZone: "UTC" });

  return {
    epochNumber,
    epochLabel,
    nextEpochNumber,
    nextEpochLabel,
    daysInEpoch,
    currentDayOfEpoch,
    secondsRemainingInEpoch,
    startOfEpoch,
    endOfEpoch,
    monthKey,
    monthName,
    monthShort,
    isLive: status === "active",
    status,
  };
}

/**
 * Calculates epoch info for a given month offset relative to the current UTC month.
 * e.g. offset = -1 for previous month, 0 for current month, +1 for next month.
 */
export function getEpochForMonthOffset(offset: number, baseDate = new Date()): EpochInfo {
  const target = new Date(Date.UTC(
    baseDate.getUTCFullYear(),
    baseDate.getUTCMonth() + offset,
    1,
    0, 0, 0
  ));
  return getEpochInfo(target);
}

/**
 * Formats seconds remaining into human-readable countdown string: "Xd Yh Zm Ws"
 */
export function formatEpochCountdown(seconds: number): string {
  if (seconds <= 0) return "0d 00h 00m 00s";
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${d}d ${h.toString().padStart(2, "0")}h ${m.toString().padStart(2, "0")}m ${s.toString().padStart(2, "0")}s`;
}
