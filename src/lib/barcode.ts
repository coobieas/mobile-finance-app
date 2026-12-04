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

/**
 * Expands an 8-digit UPC-E code (number system, six digits, check digit) to the 12-digit
 * UPC-A it abbreviates. Returns null when it is not a UPC-E code.
 */
export function expandUpcE(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null;
  const [d1, d2, d3, d4, d5, d6] = code.slice(1, 7);
  let body: string;
  if (d6 === '0' || d6 === '1' || d6 === '2') body = `${d1}${d2}${d6}0000${d3}${d4}${d5}`;
  else if (d6 === '3') body = `${d1}${d2}${d3}00000${d4}${d5}`;
  else if (d6 === '4') body = `${d1}${d2}${d3}${d4}00000${d5}`;
  else body = `${d1}${d2}${d3}${d4}${d5}0000${d6}`;
  return `${code[0]}${body}${code[7]}`;
}

/**
 * A UPC-E code as a scanner reported it, as the full 8 digits where it can be: six digits
 * alone get number system 0, and seven get their check digit (the bars encode it, so the
 * scanner has verified it already). A longer code was already expanded and stays as it is.
 */
function fullUpcE(code: string): string {
  const withSystem = /^\d{6}$/.test(code) ? `0${code}` : code;
  if (!/^[01]\d{6}$/.test(withSystem)) return code;
  const upcA = expandUpcE(`${withSystem}0`);
  return upcA ? `${withSystem}${checkDigit(upcA.slice(0, 11))}` : code;
}

/** Barcode types worth scanning on food packaging. */
export const FOOD_BARCODE_TYPES = ['ean13', 'ean8', 'upc_a', 'upc_e'] as const;

/**
 * Turns what the camera reported into the cache key used for foods, or null to keep scanning.
 * UPC-E and EAN-8 are both 8 digits, so the scanner's type decides how to read them.
 */
export function barcodeFromScan(type: string, data: string): string | null {
  const code = data.trim();
  // 'upc_e' from expo-camera; older iOS builds report 'org.gs1.UPC-E'.
  const kind = type.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (kind.endsWith('upce')) {
    const full = fullUpcE(code);
    // Some scanners report UPC-E already expanded to UPC-A or EAN-13.
    if (full.length !== 8) return normalizeBarcode(full);
    const upcA = expandUpcE(full);
    return upcA ? normalizeBarcode(upcA) : null;
  }
  return normalizeBarcode(code);
}
