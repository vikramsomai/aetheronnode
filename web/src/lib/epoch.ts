// Seasons and epochs, calculated from the UTC date (no manual maintenance).
//
//   - An epoch is one UTC calendar month.
//   - A season is 12 epochs. Season 1 · Epoch 1 starts 2026-12-01 00:00 UTC,
//     Season 1 · Epoch 12 is November 2027, Season 2 · Epoch 1 starts
//     2027-12-01, and so on forever.
//   - November 2026 came before Season 1 and is shown as "Genesis".
//
// Storage is separate from display: the database keys daily rows by
// `ledgerMonth` (1 = Nov 2026, 2 = Dec 2026, ...), the same number record_node_heartbeat
// writes to daily_epoch_stats.epoch. Always query with ledgerMonth, never with the
// season epoch number.

export const SEASON_LENGTH = 12;
const LEDGER_ANCHOR = { year: 2026, month: 10 }; // Nov 2026 = ledger month 1
const SEASON_ANCHOR = { year: 2026, month: 11 }; // Dec 2026 = Season 1 · Epoch 1

export interface EpochInfo {
  /** Database key for daily_epoch_stats.epoch (1 = Nov 2026). Use for queries. */
  ledgerMonth: number;
  /** Season number (1, 2, ...); 0 for Genesis (Nov 2026). */
  seasonNumber: number;
  /** Epoch within the season, 1–12; 0 for Genesis. */
  epochNumber: number;
  /** "Season 1 · Epoch 1" or "Genesis". */
  epochLabel: string;
  /** "Season 1" or "Genesis". */
  seasonLabel: string;
  /** "Epoch 1 of 12" or "Before Season 1". */
  seasonProgressLabel: string;
  isGenesis: boolean;
  nextEpochNumber: number;
  nextSeasonNumber: number;
  nextEpochLabel: string;
  daysInEpoch: number;
  currentDayOfEpoch: number;
  secondsRemainingInEpoch: number;
  startOfEpoch: Date;
  endOfEpoch: Date;
  monthKey: string; // "2026-12"
  monthName: string; // "December 2026"
  monthShort: string; // "Dec"
  isLive: boolean;
  status: "archived" | "active" | "upcoming";
}

function monthsSince(anchor: { year: number; month: number }, year: number, month: number) {
  return (year - anchor.year) * 12 + (month - anchor.month);
}

/** Season and epoch for a month index counted from Dec 2026 (0 = S1 E1). */
function seasonFor(seasonIndex: number) {
  if (seasonIndex < 0) {
    return { season: 0, epoch: 0, label: "Genesis", seasonLabel: "Genesis" };
  }
  const season = Math.floor(seasonIndex / SEASON_LENGTH) + 1;
  const epoch = (seasonIndex % SEASON_LENGTH) + 1;
  return {
    season,
    epoch,
    label: `Season ${season} · Epoch ${epoch}`,
    seasonLabel: `Season ${season}`,
  };
}

/** Season label for a ledger month (daily_epoch_stats.epoch). */
export function labelForLedgerMonth(ledgerMonth: number): string {
  const seasonIndex = ledgerMonth - 1 - monthsSince(LEDGER_ANCHOR, SEASON_ANCHOR.year, SEASON_ANCHOR.month);
  return seasonFor(seasonIndex).label;
}

/**
 * Season/epoch metrics for a date. Transitions happen automatically at
 * 00:00 UTC on the 1st of every month; a new season starts every 1 December.
 */
export function getEpochInfo(inputDate: Date | string | number = new Date()): EpochInfo {
  const date = typeof inputDate === "object" ? inputDate : new Date(inputDate);
  const nowUtc = new Date();

  const utcYear = date.getUTCFullYear();
  const utcMonth = date.getUTCMonth();

  const ledgerMonth = Math.max(1, monthsSince(LEDGER_ANCHOR, utcYear, utcMonth) + 1);
  const seasonIndex = monthsSince(SEASON_ANCHOR, utcYear, utcMonth);
  const current = seasonFor(seasonIndex);
  const next = seasonFor(seasonIndex + 1);

  const daysInEpoch = new Date(Date.UTC(utcYear, utcMonth + 1, 0)).getUTCDate();
  const currentDayOfEpoch = date.getUTCDate();
  const startOfEpoch = new Date(Date.UTC(utcYear, utcMonth, 1, 0, 0, 0));
  const endOfEpoch = new Date(Date.UTC(utcYear, utcMonth + 1, 1, 0, 0, 0));
  const secondsRemainingInEpoch = Math.floor(Math.max(0, endOfEpoch.getTime() - nowUtc.getTime()) / 1000);

  const currentMonths = monthsSince(LEDGER_ANCHOR, nowUtc.getUTCFullYear(), nowUtc.getUTCMonth());
  const thisMonths = monthsSince(LEDGER_ANCHOR, utcYear, utcMonth);
  const status: EpochInfo["status"] =
    thisMonths < currentMonths ? "archived" : thisMonths > currentMonths ? "upcoming" : "active";

  return {
    ledgerMonth,
    seasonNumber: current.season,
    epochNumber: current.epoch,
    epochLabel: current.label,
    seasonLabel: current.seasonLabel,
    seasonProgressLabel: current.season === 0 ? "Before Season 1" : `Epoch ${current.epoch} of ${SEASON_LENGTH}`,
    isGenesis: current.season === 0,
    nextEpochNumber: next.epoch,
    nextSeasonNumber: next.season,
    nextEpochLabel: next.label,
    daysInEpoch,
    currentDayOfEpoch,
    secondsRemainingInEpoch,
    startOfEpoch,
    endOfEpoch,
    monthKey: `${utcYear}-${String(utcMonth + 1).padStart(2, "0")}`,
    monthName: date.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }),
    monthShort: date.toLocaleString("en-US", { month: "short", timeZone: "UTC" }),
    isLive: status === "active",
    status,
  };
}

/**
 * Epoch info for a month offset relative to the current UTC month
 * (-1 = previous month, 0 = current, +1 = next).
 */
export function getEpochForMonthOffset(offset: number, baseDate = new Date()): EpochInfo {
  const target = new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth() + offset, 1, 0, 0, 0));
  return getEpochInfo(target);
}

/** "Xd 00h 00m 00s" countdown. */
export function formatEpochCountdown(seconds: number): string {
  if (seconds <= 0) return "0d 00h 00m 00s";
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${d}d ${h.toString().padStart(2, "0")}h ${m.toString().padStart(2, "0")}m ${s.toString().padStart(2, "0")}s`;
}
