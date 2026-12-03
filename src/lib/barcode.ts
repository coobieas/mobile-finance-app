/** GS1 check digit for the digits before it (EAN-8, UPC-A, EAN-13, GTIN-14). */
function checkDigit(body: string): number {
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const digit = Number(body[body.length - 1 - i]);
    sum += i % 2 === 0 ? digit * 3 : digit;
  }
  return (10 - (sum % 10)) % 10;
}

export function hasValidCheckDigit(code: string): boolean {
  if (!/^\d{8,14}$/.test(code)) return false;
  return checkDigit(code.slice(0, -1)) === Number(code[code.length - 1]);
}

/**
 * Normalises a scanned or typed barcode to the form used as a cache key:
 * UPC-A (12 digits) becomes EAN-13 with a leading 0, a GTIN-14 with a leading 0 becomes
 * EAN-13, EAN-8 and EAN-13 stay as they are. Returns null for anything that is not a valid
 * retail barcode.
 */
export function normalizeBarcode(raw: string): string | null {
  let code = raw.replace(/[\s-]/g, '');
  if (!/^\d+$/.test(code)) return null;
  if (code.length === 12) code = `0${code}`;
  if (code.length === 14 && code.startsWith('0')) code = code.slice(1);
  if (code.length !== 8 && code.length !== 13) return null;
  return hasValidCheckDigit(code) ? code : null;
}
