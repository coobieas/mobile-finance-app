/** Times of day typed by a person, as on the reminders and entry screens. */

export interface TimeOfDay {
  hour: number;
  minute: number;
}

/** "9:05", "09:05" or a bare hour ("9", "19") → hour and minute; null for anything else. */
export function parseTime(text: string): TimeOfDay | null {
  const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(text.trim());
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = m[2] ? Number(m[2]) : 0;
  return hour <= 23 && minute <= 59 ? { hour, minute } : null;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** A parsed time back as "HH:MM". */
export function formatTime(time: TimeOfDay): string {
  return `${pad(time.hour)}:${pad(time.minute)}`;
}

/**
 * Digits typed on a number pad (it has no colon) → a time as far as typed: "905" → "9:05",
 * "1930" → "19:30". Three digits that start with a possible hour keep it ("193" → "19:3"),
 * so typing 19:30 or erasing the last digit of "09:00" does not jump to another reading.
 * One or two digits stay as typed and read as a whole hour.
 */
export function maskTimeInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length === 3) {
    return Number(digits.slice(0, 2)) <= 23
      ? `${digits.slice(0, 2)}:${digits[2]}`
      : `${digits[0]}:${digits.slice(1)}`;
  }
  if (digits.length === 4) return `${digits.slice(0, 2)}:${digits.slice(2)}`;
  return digits;
}
