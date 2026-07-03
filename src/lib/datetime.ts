/**
 * Asia/Ho_Chi_Minh is a fixed UTC+7 offset with no DST, so a constant-offset
 * calculation is safe here and avoids depending on ICU tz data.
 */
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export function vnDateString(date: Date): string {
  const vnTime = new Date(date.getTime() + VN_OFFSET_MS);
  const year = vnTime.getUTCFullYear();
  const month = String(vnTime.getUTCMonth() + 1).padStart(2, "0");
  const day = String(vnTime.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDaysToDateString(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(year as number, (month as number) - 1, day));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/** The UTC instant corresponding to 00:00 on `date`'s VN calendar day. */
export function startOfVnDayUtc(date: Date): Date {
  const [year, month, day] = vnDateString(date).split("-").map(Number);
  return new Date(Date.UTC(year as number, (month as number) - 1, day as number) - VN_OFFSET_MS);
}
