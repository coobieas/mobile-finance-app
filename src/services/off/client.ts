import { parseOffProduct, type OffProduct } from './parse';
import { createRateLimiter } from '@/lib/rate-limit';

export const OFF_BASE_URL = 'https://world.openfoodfacts.org';

/**
 * Open Food Facts asks every app to identify itself as "AppName/Version (contact)".
 * TODO: put the project's contact e-mail here before release.
 */
export const OFF_CONTACT = '';
export const OFF_USER_AGENT = OFF_CONTACT ? `Kalorii/1.0 (${OFF_CONTACT})` : 'Kalorii/1.0';

const FIELDS = [
  'code',
  'product_name',
  'product_name_ru',
  'generic_name',
  'generic_name_ru',
  'brands',
  'nutrition',
  'nutriments',
  'nutrition_data_per',
  'serving_size',
  'serving_quantity',
  'quantity',
  'product_quantity',
].join(',');

const TIMEOUT_MS = 10_000;

export type OffError =
  | { kind: 'not_found' }
  | { kind: 'no_nutrition' }
  | { kind: 'rate_limited'; retryInMs: number }
  | { kind: 'network' }
  | { kind: 'server' };

export class OffRequestError extends Error {
  constructor(readonly error: OffError) {
    super(`Open Food Facts: ${error.kind}`);
  }
}

export interface OffClient {
  /** Product by barcode; throws OffRequestError. */
  getProduct(barcode: string): Promise<OffProduct>;
  /** Full-text search. Limited to 10 per minute: call on an explicit action, never per keystroke. */
  search(query: string): Promise<OffProduct[]>;
}

interface Options {
  fetch?: typeof fetch;
  now?: () => number;
  baseUrl?: string;
}

export function createOffClient({
  fetch: fetchImpl = fetch,
  now = Date.now,
  baseUrl = OFF_BASE_URL,
}: Options = {}): OffClient {
  const productLimit = createRateLimiter(15, 60_000, now);
  const searchLimit = createRateLimiter(10, 60_000, now);

  async function request(url: string, limiter: ReturnType<typeof createRateLimiter>) {
    const wait = limiter.acquire();
    if (wait > 0) throw new OffRequestError({ kind: 'rate_limited', retryInMs: wait });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetchImpl(url, {
        headers: { 'User-Agent': OFF_USER_AGENT, Accept: 'application/json' },
        signal: controller.signal,
      });
    } catch {
      throw new OffRequestError({ kind: 'network' });
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 404) throw new OffRequestError({ kind: 'not_found' });
    if (res.status === 429 || res.status === 503) {
      throw new OffRequestError({ kind: 'rate_limited', retryInMs: 60_000 });
    }
    if (!res.ok) throw new OffRequestError({ kind: 'server' });
    try {
      return (await res.json()) as Record<string, unknown>;
    } catch {
      throw new OffRequestError({ kind: 'server' });
    }
  }

  return {
    async getProduct(barcode) {
      const url = `${baseUrl}/api/v3/product/${encodeURIComponent(barcode)}?fields=${FIELDS}&lc=ru`;
      const body = await request(url, productLimit);
      if (body.status === 'failure' || !body.product)
        throw new OffRequestError({ kind: 'not_found' });
      const parsed = parseOffProduct(body.product);
      if (!parsed.product) throw new OffRequestError({ kind: 'no_nutrition' });
      return parsed.product;
    },

    async search(query) {
      // Built by hand: React Native's URLSearchParams has historically been incomplete.
      const params = Object.entries({
        search_terms: query,
        search_simple: '1',
        action: 'process',
        json: '1',
        page_size: '20',
        lc: 'ru',
        fields: FIELDS,
      })
        .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
        .join('&');
      const body = await request(`${baseUrl}/cgi/search.pl?${params}`, searchLimit);
      const products = Array.isArray(body.products) ? body.products : [];
      const seen = new Set<string>();
      const result: OffProduct[] = [];
      for (const raw of products) {
        const parsed = parseOffProduct(raw).product;
        if (parsed && !seen.has(parsed.barcode)) {
          seen.add(parsed.barcode);
          result.push(parsed);
        }
      }
      return result;
    },
  };
}
