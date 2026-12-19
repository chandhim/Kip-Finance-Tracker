import type { IntervalBounds, IntervalPreset } from "./types";

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DMY_SLASH_RE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/;

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const MONTH_LONG_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export interface CalendarCell {
  iso: string;
  day: number;
  inMonth: boolean;
}

export function formatMonthYear(year: number, monthIndex0: number): string {
  const d = new Date(Date.UTC(year, monthIndex0, 1));
  return `${MONTH_LONG_NAMES[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/**
 * Builds a 6x7 Monday-first month grid (42 cells) for calendar pickers.
 * Out-of-range month indexes are normalised (e.g. month 12 -> January next year).
 */
export function buildMonthGrid(year: number, monthIndex0: number): CalendarCell[] {
  const first = new Date(Date.UTC(year, monthIndex0, 1));
  const normYear = first.getUTCFullYear();
  const normMonth = first.getUTCMonth();
  const mondayOffset = (first.getUTCDay() + 6) % 7;
  const startMs = first.getTime() - mondayOffset * 86_400_000;
  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(startMs + i * 86_400_000);
    cells.push({
      iso: `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`,
      day: d.getUTCDate(),
      inMonth: d.getUTCFullYear() === normYear && d.getUTCMonth() === normMonth,
    });
  }
  return cells;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function toLocalDateString(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function todayLocalDate(): string {
  return toLocalDateString(new Date());
}

export function isValidCalendarDate(isoDate: string): boolean {
  const match = ISO_DATE_RE.exec(isoDate.trim());
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

/**
 * Parses YYYY-MM-DD, DD/MM/YYYY, DD-MM-YY, DD-MM-YYYY, DD.MM.YYYY
 * and verifies that the result is a real calendar date (e.g. rejects Feb 30).
 */
export function parseFlexibleDate(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  // Handle ISO date or ISO datetime prefix YYYY-MM-DD...
  const isoPrefix = trimmed.slice(0, 10);
  if (ISO_DATE_RE.test(isoPrefix) && (trimmed.length === 10 || trimmed[10] === "T" || trimmed[10] === " ")) {
    return isValidCalendarDate(isoPrefix) ? isoPrefix : null;
  }

  // Handle DD/MM/YYYY, DD-MM-YY, DD-MM-YYYY, DD.MM.YYYY
  const dmyMatch = DMY_SLASH_RE.exec(trimmed);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    let year = Number(dmyMatch[3]);
    if (dmyMatch[3].length === 2) {
      year = year >= 70 ? 1900 + year : 2000 + year;
    }
    const candidate = `${year}-${pad2(month)}-${pad2(day)}`;
    return isValidCalendarDate(candidate) ? candidate : null;
  }

  return null;
}

export function parseIsoToUtcMidnight(isoDate: string): number {
  const match = ISO_DATE_RE.exec(isoDate);
  if (!match) {
    throw new Error(`Invalid ISO calendar date: ${isoDate}`);
  }
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function addDays(isoDate: string, deltaDays: number): string {
  const ms = parseIsoToUtcMidnight(isoDate) + deltaDays * 86_400_000;
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function daysBetween(dateA: string, dateB: string): number {
  const msA = parseIsoToUtcMidnight(dateA);
  const msB = parseIsoToUtcMidnight(dateB);
  return Math.round((msB - msA) / 86_400_000);
}

export function formatDisplayDate(isoDate: string): string {
  const match = ISO_DATE_RE.exec(isoDate);
  if (!match) {
    return isoDate;
  }
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthName = MONTH_NAMES[monthIdx] ?? "";
  return `${day} ${monthName} ${year}`;
}

function clampDayInMonth(year: number, monthIndex0: number, day: number): string {
  const lastDay = new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
  const safeDay = Math.min(Math.max(1, day), lastDay);
  return `${year}-${pad2(monthIndex0 + 1)}-${pad2(safeDay)}`;
}

export function computeIntervalRange(
  preset: IntervalPreset,
  anchorDate: string,
  paydayStartDay: number = 1,
  customStart?: string | null,
  customEnd?: string | null,
): IntervalBounds {
  const safePayday = Math.min(28, Math.max(1, Math.floor(paydayStartDay)));
  const safeAnchor = isValidCalendarDate(anchorDate) ? anchorDate : todayLocalDate();
  const [yearStr, monthStr, dayStr] = safeAnchor.split("-");
  const year = Number(yearStr);
  const monthIdx = Number(monthStr) - 1;
  const day = Number(dayStr);

  switch (preset) {
    case "all":
      return { start: null, end: null, label: "All time" };

    case "today": {
      const today = todayLocalDate();
      return { start: today, end: today, label: `Today (${formatDisplayDate(today)})` };
    }

    case "day":
      return { start: safeAnchor, end: safeAnchor, label: formatDisplayDate(safeAnchor) };

    case "week": {
      const d = new Date(Date.UTC(year, monthIdx, day));
      const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
      const start = addDays(safeAnchor, -dow);
      const end = addDays(start, 6);
      return { start, end, label: `${formatDisplayDate(start)} – ${formatDisplayDate(end)}` };
    }

    case "month": {
      if (safePayday === 1) {
        const start = `${year}-${pad2(monthIdx + 1)}-01`;
        const lastDay = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();
        const end = `${year}-${pad2(monthIdx + 1)}-${pad2(lastDay)}`;
        return { start, end, label: `${MONTH_NAMES[monthIdx]} ${year}` };
      }
      // Payday-aligned month: if anchor day < payday, period started last month on payday
      let startYear = year;
      let startMonthIdx = monthIdx;
      if (day < safePayday) {
        startMonthIdx -= 1;
        if (startMonthIdx < 0) {
          startMonthIdx = 11;
          startYear -= 1;
        }
      }
      const start = clampDayInMonth(startYear, startMonthIdx, safePayday);
      let nextYear = startYear;
      let nextMonthIdx = startMonthIdx + 1;
      if (nextMonthIdx > 11) {
        nextMonthIdx = 0;
        nextYear += 1;
      }
      const nextStart = clampDayInMonth(nextYear, nextMonthIdx, safePayday);
      const end = addDays(nextStart, -1);
      return { start, end, label: `${formatDisplayDate(start)} – ${formatDisplayDate(end)}` };
    }

    case "year": {
      const start = `${year}-01-01`;
      const end = `${year}-12-31`;
      return { start, end, label: `${year}` };
    }

    case "range": {
      const s = customStart && isValidCalendarDate(customStart) ? customStart : safeAnchor;
      const e = customEnd && isValidCalendarDate(customEnd) ? customEnd : s;
      const start = s <= e ? s : e;
      const end = s <= e ? e : s;
      return { start, end, label: `${formatDisplayDate(start)} – ${formatDisplayDate(end)}` };
    }
  }
}

export function stepIntervalAnchor(
  preset: IntervalPreset,
  anchorDate: string,
  direction: -1 | 1,
): string {
  const safeAnchor = isValidCalendarDate(anchorDate) ? anchorDate : todayLocalDate();
  const [yearStr, monthStr, dayStr] = safeAnchor.split("-");
  const year = Number(yearStr);
  const monthIdx = Number(monthStr) - 1;
  const day = Number(dayStr);

  switch (preset) {
    case "today":
    case "day":
      return addDays(safeAnchor, direction);
    case "week":
      return addDays(safeAnchor, direction * 7);
    case "month": {
      const targetMonth = monthIdx + direction;
      const d = new Date(Date.UTC(year, targetMonth, 1));
      return clampDayInMonth(d.getUTCFullYear(), d.getUTCMonth(), day);
    }
    case "year":
      return clampDayInMonth(year + direction, monthIdx, day);
    case "all":
    case "range":
      return safeAnchor;
  }
}
