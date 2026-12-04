import { hasValidCheckDigit, normalizeBarcode } from '@/lib/barcode';

describe('barcodes', () => {
  it('checks GS1 check digits', () => {
    expect(hasValidCheckDigit('4006381333931')).toBe(true);
    expect(hasValidCheckDigit('4006381333932')).toBe(false);
    expect(hasValidCheckDigit('96385074')).toBe(true);
  });

  it('normalises to EAN-13 or EAN-8', () => {
    expect(normalizeBarcode('4006381333931')).toBe('4006381333931');
    expect(normalizeBarcode('400 6381-333931')).toBe('4006381333931');
    expect(normalizeBarcode('036000291452')).toBe('0036000291452'); // UPC-A
    expect(normalizeBarcode('04006381333931')).toBe('4006381333931'); // GTIN-14
    expect(normalizeBarcode('96385074')).toBe('96385074'); // EAN-8
  });

  it('rejects anything else', () => {
    for (const bad of ['', 'abc', '123', '4006381333932', '14006381333938']) {
      expect(normalizeBarcode(bad)).toBeNull();
    }
  });
});
