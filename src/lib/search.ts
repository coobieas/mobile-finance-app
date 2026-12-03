/** Lower-case, ё → е, single spaces. Used both when saving a food and when searching. */
export function normalizeSearch(text: string): string {
  return text.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

/** Words of a search query, each turned into a LIKE pattern with % and _ escaped by "\". */
export function likePatterns(query: string): string[] {
  const words = normalizeSearch(query).split(' ').filter(Boolean);
  return words.map((w) => `%${w.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
}
