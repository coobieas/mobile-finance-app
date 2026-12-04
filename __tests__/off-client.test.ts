/**
 * @jest-environment node
 */
import { createOffClient, OffRequestError, type OffError } from '@/services/off/client';
import { createRateLimiter } from '@/services/off/rate-limit';

const product = {
  code: '3017624010701',
  product_name: 'Nutella',
  brands: 'Ferrero',
  nutriments: {
    'energy-kcal_100g': 539,
    proteins_100g: 6.3,
    fat_100g: 30.9,
    carbohydrates_100g: 57.5,
  },
};

function fakeFetch(status: number, body: unknown) {
  return jest.fn(
    async () => new Response(JSON.stringify(body), { status }),
  ) as unknown as typeof fetch;
}

async function errorOf(p: Promise<unknown>): Promise<OffError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof OffRequestError) return e.error;
    throw e;
  }
  throw new Error('expected an error');
}

describe('rate limiter', () => {
  it('allows `limit` calls per window and then says how long to wait', () => {
    let t = 0;
    const limiter = createRateLimiter(2, 60_000, () => t);
    expect(limiter.acquire()).toBe(0);
    t = 10_000;
    expect(limiter.acquire()).toBe(0);
    t = 20_000;
    expect(limiter.acquire()).toBe(40_000);
    t = 60_000;
    expect(limiter.acquire()).toBe(0);
  });
});

describe('Open Food Facts client', () => {
  it('reads a product by barcode with fields, language and a User-Agent', async () => {
    const fetch = fakeFetch(200, { status: 'success', product });
    const client = createOffClient({ fetch });
    const p = await client.getProduct('3017624010701');
    expect(p).toMatchObject({ name: 'Nutella', brand: 'Ferrero', per100: { kcal100: 539 } });

    const [url, init] = (fetch as jest.Mock).mock.calls[0];
    expect(url).toMatch(
      /^https:\/\/world\.openfoodfacts\.org\/api\/v3\/product\/3017624010701\?fields=code,/,
    );
    expect(url).toContain('&lc=ru');
    expect(init.headers['User-Agent']).toMatch(/^Kalorii\/1\.0/);
  });

  it('maps HTTP failures to error kinds', async () => {
    expect(await errorOf(createOffClient({ fetch: fakeFetch(404, {}) }).getProduct('1'))).toEqual({
      kind: 'not_found',
    });
    expect(
      await errorOf(
        createOffClient({ fetch: fakeFetch(200, { status: 'failure' }) }).getProduct('1'),
      ),
    ).toEqual({ kind: 'not_found' });
    expect(await errorOf(createOffClient({ fetch: fakeFetch(503, {}) }).getProduct('1'))).toEqual({
      kind: 'rate_limited',
      retryInMs: 60_000,
    });
    expect(await errorOf(createOffClient({ fetch: fakeFetch(500, {}) }).getProduct('1'))).toEqual({
      kind: 'server',
    });
    const offline = jest.fn(async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    expect(await errorOf(createOffClient({ fetch: offline }).getProduct('1'))).toEqual({
      kind: 'network',
    });
    expect(
      await errorOf(
        createOffClient({
          fetch: fakeFetch(200, { status: 'success', product: { code: '3017624010701' } }),
        }).getProduct('1'),
      ),
    ).toEqual({ kind: 'no_nutrition' });
  });

  it('searches with the legacy full-text endpoint and drops unusable or repeated products', async () => {
    const fetch = fakeFetch(200, {
      count: 3,
      products: [product, { code: 'bad' }, product],
    });
    const results = await createOffClient({ fetch }).search('нутелла');
    expect(results.map((r) => r.barcode)).toEqual(['3017624010701']);
    const url = new URL((fetch as jest.Mock).mock.calls[0][0]);
    expect(url.pathname).toBe('/cgi/search.pl');
    expect(url.searchParams.get('search_terms')).toBe('нутелла');
    expect(url.searchParams.get('json')).toBe('1');
  });

  it('stops itself at 10 searches a minute', async () => {
    const t = 0;
    const client = createOffClient({ fetch: fakeFetch(200, { products: [] }), now: () => t });
    for (let i = 0; i < 10; i++) await client.search('x');
    const error = await errorOf(client.search('x'));
    expect(error.kind).toBe('rate_limited');
  });
});
