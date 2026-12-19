export function toMinorUnits(major: number): number {
  if (!Number.isFinite(major)) {
    throw new Error(`Invalid monetary amount: ${String(major)}`);
  }
  return Math.round(major * 100);
}

export function fromMinorUnits(minor: number): number {
  if (!Number.isFinite(minor)) {
    throw new Error(`Invalid minor units: ${String(minor)}`);
  }
  return minor / 100;
}

export interface FormatMoneyOptions {
  signed?: boolean;
  hideValue?: boolean;
  showDecimals?: boolean;
}

export function formatMoney(
  minor: number,
  currency: string = "LKR",
  options: FormatMoneyOptions = {},
): string {
  if (options.hideValue) {
    return `${currency} ••••••`;
  }
  const safeMinor = Number.isFinite(minor) ? Math.round(minor) : 0;
  const isNegative = safeMinor < 0;
  const absMajor = Math.abs(safeMinor) / 100;
  const showDecimals = options.showDecimals ?? true;

  const formatted = absMajor.toLocaleString("en-US", {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  });

  const sign = isNegative ? "-" : options.signed && safeMinor > 0 ? "+" : "";
  return `${sign}${currency} ${formatted}`;
}

export function parseMajorInput(input: string): number | null {
  const cleaned = input.replace(/,/g, "").trim();
  if (!cleaned) {
    return null;
  }
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) {
    return null;
  }
  const value = Number(cleaned);
  if (!Number.isFinite(value)) {
    return null;
  }
  return toMinorUnits(value);
}
