// Pure rules for reminders, kept apart from the database so they can be tested.

/** The most reminders one phone gets for one campaign, so a reminder never turns into nagging. */
export const MAX_REMINDERS = 3;

/** Hours without any progress before the first reminder, and between reminders. */
export const FIRST_AFTER_HOURS = 20;
export const BETWEEN_HOURS = 44;

/**
 * Reminders go out only at a reasonable hour in Israel, and never on Shabbat:
 * Sunday to Thursday 10:00–20:59, Friday 10:00–12:59.
 */
export function canSendNow(now: Date = new Date()): boolean {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(now);
  const day = parts.find((p) => p.type === 'weekday')?.value;
  const hour = Number(parts.find((p) => p.type === 'hour')?.value);
  if (day === 'Sat') return false;
  if (day === 'Fri') return hour >= 10 && hour < 13;
  return hour >= 10 && hour < 21;
}

export interface ReminderUnit {
  id: number;
  name: string;
  parts: number;
}

/** The notification: a gentle line, and where a tap leads. */
export function reminderMessage(campaignTitle: string, slug: string, units: ReminderUnit[], chapters: boolean): { title: string; body: string; url: string } {
  const one = units.length === 1 ? units[0] : null;
  const body = one
    ? `${one.name} עוד מחכה לקריאה. אחרי הקריאה אפשר לסמן ״קראתי״.`
    : `נשארו לך ${units.length} ${chapters ? 'פרקים' : 'חלקים'} לקריאה. כל אחד מקרב את הסיום.`;
  return {
    title: `תזכורת · ${campaignTitle}`,
    body,
    url: one ? (one.parts > 1 ? `/c/${slug}/u/${one.id}` : `/c/${slug}/read/${one.id}`) : `/c/${slug}`,
  };
}
