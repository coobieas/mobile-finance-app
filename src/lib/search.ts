/** Lower-case, ё → е, single spaces. Used both when saving a food and when searching. */
export function normalizeSearch(text: string): string {
  return text.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

/** Whether every word of the query is in the text, both normalized; true for an empty query. */
export function matchesWords(text: string, query: string): boolean {
  const haystack = normalizeSearch(text);
  return normalizeSearch(query)
    .split(' ')
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

/** Text for a LIKE pattern with % and _ escaped by "\". */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Words of a search query, each turned into a LIKE pattern with % and _ escaped by "\". */
export function likePatterns(query: string): string[] {
  const words = normalizeSearch(query).split(' ').filter(Boolean);
  return words.map((w) => `%${escapeLike(w)}%`);
}
