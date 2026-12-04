/** Long enough for a few paragraphs, short enough to stay a note. */
export const NOTE_MAX = 1000;

export type NoteResult = { value: string | null } | { error: 'too_long' };

/** The text to keep: trimmed, null when empty (the note is removed), at most NOTE_MAX. */
export function validateNote(text: string): NoteResult {
  const value = text.trim();
  if (value.length > NOTE_MAX) return { error: 'too_long' };
  return { value: value === '' ? null : value };
}
