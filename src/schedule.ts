// Checks run at fixed Copenhagen times. GitHub Actions cron is UTC-only, so the
// workflow schedules both possible UTC hours per slot and the run that does not
// match the current daylight-saving offset is skipped.
export const LOCAL_HOURS = [8, 15];
const UTC_CRON_HOURS = [6, 7, 13, 14];

export function isDue(schedule: string | undefined, now: Date): boolean {
  if (!schedule?.trim()) return true;
  const cronHour = Number(schedule.trim().split(/\s+/u)[1]);
  if (!UTC_CRON_HOURS.includes(cronHour)) {
    throw new Error("Scheduled cron does not match a supported Copenhagen slot; update src/schedule.ts");
  }
  const localHour = Number(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Copenhagen",
    hour: "2-digit",
    hourCycle: "h23",
  }).format(now));
  const offset = (localHour - now.getUTCHours() + 24) % 24;
  return LOCAL_HOURS.includes((cronHour + offset) % 24);
}
