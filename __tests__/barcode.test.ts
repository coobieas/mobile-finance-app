import { barcodeFromScan, expandUpcE, hasValidCheckDigit, normalizeBarcode } from '@/lib/barcode';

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

describe('scanned barcodes', () => {
  it('expands UPC-E to UPC-A', () => {
    expect(expandUpcE('04252614')).toBe('042100005264'); // last digit 0–2
    expect(expandUpcE('01234531')).toBe('012300000451'); // 3
    expect(expandUpcE('01234543')).toBe('012340000053'); // 4
    expect(expandUpcE('01234565')).toBe('012345000065'); // 5–9
    expect(expandUpcE('42526145')).toBeNull(); // number system must be 0 or 1
    expect(expandUpcE('4252614')).toBeNull();
  });

  it('reads 8 digits as UPC-E or EAN-8 by the scanner type', () => {
    expect(barcodeFromScan('upc_e', '04252614')).toBe('0042100005264');
    expect(barcodeFromScan('org.gs1.UPC-E', '04252614')).toBe('0042100005264');
    expect(barcodeFromScan('ean8', '96385074')).toBe('96385074');
    expect(barcodeFromScan('ean13', ' 4607001771777 ')).toBe('4607001771777');
    expect(barcodeFromScan('upc_a', '036000291452')).toBe('0036000291452');
  });

  it('reads UPC-E however the scanner reports it', () => {
    expect(barcodeFromScan('upc_e', '425261')).toBe('0042100005264'); // digits only
    expect(barcodeFromScan('upc_e', '0425261')).toBe('0042100005264'); // no check digit
    expect(barcodeFromScan('upc_e', '042100005264')).toBe('0042100005264'); // as UPC-A
    expect(barcodeFromScan('upc_e', '0042100005264')).toBe('0042100005264'); // as EAN-13
    expect(barcodeFromScan('upc_e', '042100005265')).toBeNull();
    expect(barcodeFromScan('upc_e', '4252614')).toBeNull(); // number system must be 0 or 1
  });

  it('ignores misreads', () => {
    expect(barcodeFromScan('ean13', '4607001771778')).toBeNull();
    expect(barcodeFromScan('upc_e', '04252615')).toBeNull();
    expect(barcodeFromScan('qr', 'https://example.com')).toBeNull();
  });
});
