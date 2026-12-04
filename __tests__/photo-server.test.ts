import {
  createCallerLimiter,
  ESTIMATE_SCHEMA,
  LABEL_SCHEMA,
  MAX_BASE64_CHARS,
  parseRequest,
  toEstimate,
  toLabel,
  userPrompt,
} from '../supabase/functions/estimate-photo/estimate';
import { parseLabelReading, parsePhotoEstimate } from '@/services/photo/parse';

const PHOTO = 'AAAABBBBCCCCDDDD';

describe('photo server request', () => {
  it('accepts what the app sends', () => {
    expect(
      parseRequest({ image: { base64: PHOTO, mimeType: 'image/jpeg' }, locale: 'ru' }),
    ).toEqual({
      ok: true,
      request: { image: { data: PHOTO, mediaType: 'image/jpeg' }, locale: 'ru', task: 'meal' },
    });
    expect(
      parseRequest({ image: { base64: PHOTO, mimeType: 'image/jpeg' }, task: 'label' }),
    ).toMatchObject({ ok: true, request: { task: 'label' } });
  });

  it('tolerates data URLs, line breaks, image/jpg and a missing type or locale', () => {
    const parsed = parseRequest({
      image: { base64: `data:image/jpeg;base64,AAAA\nBBBB\r\nCCCCDDDD`, mimeType: 'image/JPG' },
    });
    expect(parsed).toEqual({
      ok: true,
      request: { image: { data: PHOTO, mediaType: 'image/jpeg' }, locale: 'ru', task: 'meal' },
    });
    expect(parseRequest({ image: { base64: PHOTO } })).toMatchObject({ ok: true });
  });

  it.each([
    [null, 400, 'invalid_request'],
    [{}, 400, 'invalid_request'],
    [{ image: { base64: 42 } }, 400, 'invalid_request'],
    [{ image: { base64: 'not base64!' } }, 400, 'invalid_request'],
    [{ image: { base64: 'AAAA' } }, 400, 'invalid_request'],
    [{ image: { base64: PHOTO, mimeType: 'image/heic' } }, 415, 'unsupported_type'],
    [{ image: { base64: PHOTO }, task: 'menu' }, 400, 'invalid_request'],
    [{ image: { base64: 'A'.repeat(MAX_BASE64_CHARS + 4) } }, 413, 'too_large'],
  ])('rejects %#', (body, status, error) => {
    expect(parseRequest(body)).toEqual({ ok: false, status, error });
  });

  it('asks for names in the photo screen language', () => {
    expect(userPrompt('ru')).toContain('Russian');
    expect(userPrompt('EN')).toContain('English');
    expect(userPrompt('xx')).toContain('Russian');
  });
});

describe('photo server answer', () => {
  it('requires every field and no others, as structured outputs need', () => {
    const item = ESTIMATE_SCHEMA.properties.items.items;
    expect([...item.required].sort()).toEqual(Object.keys(item.properties).sort());
    expect(item.additionalProperties).toBe(false);
  });

  it('rounds the model answer into the shape the app parses', () => {
    const estimate = toEstimate(
      JSON.stringify({
        items: [
          {
            name: '  Борщ  ',
            grams: 300.4,
            kcal: 150.6,
            protein: 5.04,
            fat: 6.66,
            carbs: 18,
            confidence: 'high',
          },
          { name: '', grams: 100, kcal: 50, protein: 1, fat: 1, carbs: 1, confidence: 'low' },
          { name: 'Хлеб', grams: 0, kcal: 80, protein: 3, fat: 1, carbs: 15, confidence: 'low' },
          { name: 'Сметана', grams: 20, kcal: 40, protein: -1, fat: 4, carbs: 1, confidence: '?' },
        ],
      }),
    );
    expect(estimate).toEqual({
      items: [
        {
          name: 'Борщ',
          grams: 300,
          kcal: 151,
          protein: 5,
          fat: 6.7,
          carbs: 18,
          confidence: 'high',
        },
        {
          name: 'Сметана',
          grams: 20,
          kcal: 40,
          protein: 0,
          fat: 4,
          carbs: 1,
          confidence: 'medium',
        },
      ],
    });
    // What the server sends passes the app's own checks unchanged.
    expect(parsePhotoEstimate(estimate)).toEqual(estimate);
  });

  it('keeps at most ten dishes', () => {
    const item = { name: 'Оливка', grams: 5, kcal: 6, protein: 0, fat: 0.6, carbs: 0.2 };
    const estimate = toEstimate(JSON.stringify({ items: Array(12).fill(item) }));
    expect(estimate?.items).toHaveLength(10);
  });

  it.each(['', 'Here is the estimate', '[]', '{"dishes": []}', 'null'])(
    'rejects an answer that is not the expected JSON: %p',
    (text) => {
      expect(toEstimate(text)).toBeNull();
    },
  );
});

describe('per-caller limit', () => {
  it('lets a caller through again once the window passes', () => {
    let t = 0;
    const limiter = createCallerLimiter(2, 60_000, () => t);
    expect(limiter.take('a')).toBe(true);
    expect(limiter.take('a')).toBe(true);
    expect(limiter.take('a')).toBe(false);
    expect(limiter.take('b')).toBe(true);
    t = 60_000;
    expect(limiter.take('a')).toBe(true);
  });

  it('stays correct after clearing out many idle callers', () => {
    let t = 0;
    const limiter = createCallerLimiter(1, 1_000, () => t);
    for (let i = 0; i <= 5_000; i++) limiter.take(`caller-${i}`);
    t = 2_000;
    expect(limiter.take('fresh')).toBe(true);
    // An old caller starts from zero rather than being remembered as over the limit.
    expect(limiter.take('caller-0')).toBe(true);
  });
});

describe('photo server label', () => {
  const copy = (fields: Record<string, unknown>) =>
    JSON.stringify({
      found: true,
      name: null,
      brand: null,
      basis: '100g',
      serving_grams: null,
      kcal: null,
      kj: null,
      protein: null,
      fat: null,
      carbs: null,
      fiber: null,
      sugar: null,
      salt: null,
      sodium: null,
      ...fields,
    });

  it('requires every field and no others, as structured outputs need', () => {
    expect([...LABEL_SCHEMA.required].sort()).toEqual(Object.keys(LABEL_SCHEMA.properties).sort());
    expect(LABEL_SCHEMA.additionalProperties).toBe(false);
  });

  it('passes per-100 g values on, keeping unprinted ones unknown', () => {
    expect(
      toLabel(copy({ name: ' Кефир 2,5% ', basis: '100ml', kcal: 53, protein: 2.9, fat: 2.5 })),
    ).toEqual({
      label: {
        name: 'Кефир 2,5%',
        brand: null,
        per: '100ml',
        servingGrams: null,
        kcal: 53,
        protein: 2.9,
        fat: 2.5,
        carbs: null,
        fiber: null,
        sugar: null,
        salt: null,
      },
    });
  });

  it('scales per-serving values and counts kcal from kJ and salt from sodium', () => {
    expect(
      toLabel(copy({ basis: 'serving', serving_grams: 30, kj: 502, carbs: 18.2, sodium: 0.06 })),
    ).toMatchObject({
      label: { per: '100g', servingGrams: 30, kcal: 400, carbs: 60.7, salt: 0.5 },
    });
  });

  it('reads nothing without a table, energy or serving size', () => {
    expect(toLabel(copy({ found: false }))).toEqual({ label: null });
    expect(toLabel(copy({ protein: 3 }))).toEqual({ label: null });
    expect(toLabel(copy({ basis: 'serving', kcal: 120 }))).toEqual({ label: null });
    expect(toLabel('not json')).toBeNull();
    expect(toLabel('{}')).toBeNull();
  });

  it('gives the app what it accepts', () => {
    const answer = toLabel(copy({ kcal: 366, protein: 11.9, fat: 7.2, carbs: 59.5, fiber: 10 }));
    expect(parseLabelReading(answer)).toMatchObject({ kcal: 366, fiber: 10, sugar: null });
  });
});
