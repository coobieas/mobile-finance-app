/**
 * @jest-environment node
 */
import {
  draftFromEstimate,
  draftTotal,
  validatePhotoItems,
  withGrams,
  withNutrient,
} from '@/features/photo/model';
import {
  createDemoPhotoClient,
  createPhotoClient,
  defaultPhotoClient,
  PHOTO_ENDPOINT,
  PhotoRequestError,
  type PhotoError,
} from '@/services/photo/client';
import { parsePhotoEstimate, type PhotoEstimate } from '@/services/photo/parse';

const IMAGE = { base64: 'aGVsbG8=', mimeType: 'image/jpeg' };
const soup = { name: 'Борщ', grams: 300, kcal: 150, protein: 6, fat: 6, carbs: 18 };

describe('parsePhotoEstimate', () => {
  it('keeps plausible dishes and drops the rest', () => {
    const { items } = parsePhotoEstimate({
      items: [
        { ...soup, name: '  Борщ ', confidence: 'high' },
        { ...soup, name: '' }, // no name
        { ...soup, grams: 0 }, // no weight
        { ...soup, kcal: 3000 }, // 1000 kcal per 100 g
        { ...soup, protein: 200, fat: 100, carbs: 100 }, // more macros than weight
        { name: 'Хлеб', grams: 30.4, kcal: 79.6, protein: 2.66 }, // missing macros count as 0
        'garbage',
      ],
    });
    expect(items).toEqual([
      { ...soup, confidence: 'high' },
      { name: 'Хлеб', grams: 30, kcal: 80, protein: 2.7, fat: 0, carbs: 0, confidence: 'medium' },
    ]);
  });

  it('treats anything else as no dishes', () => {
    expect(parsePhotoEstimate(null).items).toEqual([]);
    expect(parsePhotoEstimate({ items: 'x' }).items).toEqual([]);
  });
});

describe('createPhotoClient', () => {
  const respond = (status: number, body: unknown) =>
    jest.fn(async () => new Response(JSON.stringify(body), { status }));
  const kindOf = async (promise: Promise<unknown>): Promise<PhotoError['kind']> => {
    try {
      await promise;
    } catch (e) {
      if (e instanceof PhotoRequestError) return e.error.kind;
      throw e;
    }
    throw new Error('expected a failure');
  };

  it('sends the photo and returns the checked dishes', async () => {
    const fetch = respond(200, { items: [soup] });
    const client = createPhotoClient({ endpoint: 'https://example.test/estimate', fetch });
    const result = await client.estimate(IMAGE);
    expect(result.items).toEqual([{ ...soup, confidence: 'medium' }]);
    const [url, init] = (fetch.mock.calls[0] as unknown as [string, RequestInit]) ?? [];
    expect(url).toBe('https://example.test/estimate');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ image: IMAGE, locale: 'ru' });
    expect(init.headers).not.toHaveProperty('apikey');
    expect(client).toMatchObject({ demo: false, available: true });
  });

  it('sends the Supabase project key when there is one', async () => {
    const fetch = respond(200, { items: [soup] });
    const client = createPhotoClient({
      endpoint: 'https://example.test/estimate',
      apiKey: 'sb_publishable_test',
      fetch,
    });
    await client.estimate(IMAGE);
    const [, init] = (fetch.mock.calls[0] as unknown as [string, RequestInit]) ?? [];
    expect(init.headers).toMatchObject({ apikey: 'sb_publishable_test' });
  });

  it('explains failures', async () => {
    const make = (fetch: typeof globalThis.fetch) =>
      createPhotoClient({ endpoint: 'https://example.test/estimate', fetch });
    const unconfigured = createPhotoClient({ endpoint: '' });
    expect(unconfigured.available).toBe(false);
    expect(await kindOf(unconfigured.estimate(IMAGE))).toBe('not_configured');
    expect(await kindOf(make(respond(200, { items: [] })).estimate(IMAGE))).toBe('nothing_found');
    expect(await kindOf(make(respond(413, {})).estimate(IMAGE))).toBe('too_large');
    expect(await kindOf(make(respond(429, {})).estimate(IMAGE))).toBe('rate_limited');
    expect(await kindOf(make(respond(500, {})).estimate(IMAGE))).toBe('server');
    const offline = jest.fn(async () => {
      throw new TypeError('Network request failed');
    });
    expect(await kindOf(make(offline).estimate(IMAGE))).toBe('network');
  });

  it('stops accidental repeats after five photos a minute', async () => {
    let now = 0;
    const client = createPhotoClient({
      endpoint: 'https://example.test/estimate',
      fetch: respond(200, { items: [soup] }),
      now: () => now,
    });
    for (let i = 0; i < 5; i++) await client.estimate(IMAGE);
    expect(await kindOf(client.estimate(IMAGE))).toBe('rate_limited');
    now = 60_000;
    await expect(client.estimate(IMAGE)).resolves.toBeTruthy();
  });

  it('treats an unreadable answer as a server failure', async () => {
    const fetch = jest.fn(async () => new Response('<html>oops</html>', { status: 200 }));
    const client = createPhotoClient({ endpoint: 'https://example.test/estimate', fetch });
    expect(await kindOf(client.estimate(IMAGE))).toBe('server');
  });

  it('uses the demo only in development builds without a server', () => {
    expect(PHOTO_ENDPOINT).toBe('');
    expect(defaultPhotoClient().demo).toBe(__DEV__);
  });

  it('has a demo stand-in that says it is one', async () => {
    const demo = createDemoPhotoClient({ delayMs: 0 });
    expect(demo).toMatchObject({ demo: true, available: true });
    const { items } = await demo.estimate(IMAGE);
    expect(items.every((i) => i.name.startsWith('Пример'))).toBe(true);
  });
});

describe('photo draft', () => {
  const estimate: PhotoEstimate = {
    items: [
      { ...soup, confidence: 'medium' },
      { name: 'Хлеб', grams: 40, kcal: 100, protein: 3.2, fat: 0.8, carbs: 20, confidence: 'low' },
    ],
  };

  it('rescales nutrition when the weight changes', () => {
    const [item] = draftFromEstimate(estimate);
    expect(item).toMatchObject({ grams: '300', kcal: '150', protein: '6' });
    expect(withGrams(item, '200')).toMatchObject({
      grams: '200',
      kcal: '100',
      protein: '4',
      fat: '4',
      carbs: '12',
    });
    // A half-typed weight leaves the numbers alone.
    expect(withGrams(item, '')).toMatchObject({ grams: '', kcal: '150' });
  });

  it('uses a corrected number as the base for later weight changes', () => {
    const [item] = draftFromEstimate(estimate);
    const fixed = withNutrient(item, 'kcal', '210');
    expect(fixed.kcal).toBe('210');
    expect(withGrams(fixed, '150').kcal).toBe('105');
  });

  it('turns a valid draft into entries and totals it', () => {
    const items = draftFromEstimate(estimate);
    expect(draftTotal(items)).toEqual({ kcal: 250, protein: 9.2, fat: 6.8, carbs: 38 });
    expect(validatePhotoItems(items).entries).toEqual([
      { name: 'Борщ', grams: 300, kcal: 150, protein: 6, fat: 6, carbs: 18 },
      { name: 'Хлеб', grams: 40, kcal: 100, protein: 3.2, fat: 0.8, carbs: 20 },
    ]);
  });

  it('points at the dish that needs fixing', () => {
    const [soupItem, bread] = draftFromEstimate(estimate);
    expect(validatePhotoItems([{ ...soupItem, name: ' ' }, bread])).toEqual({
      entries: null,
      errors: { '0': 'name_required' },
    });
    expect(validatePhotoItems([soupItem, { ...bread, grams: '0' }]).errors).toEqual({
      '1': 'grams_invalid',
    });
    expect(validatePhotoItems([{ ...bread, kcal: '500' }]).errors).toEqual({ '1': 'kcal_invalid' });
    expect(validatePhotoItems([{ ...bread, carbs: '60' }]).errors).toEqual({
      '1': 'macros_invalid',
    });
    expect(validatePhotoItems([]).entries).toBeNull();
  });
});
