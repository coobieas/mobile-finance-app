import { createRateLimiter } from '@/lib/rate-limit';

import {
  parseLabelReading,
  parsePhotoEstimate,
  type LabelReading,
  type PhotoEstimate,
} from './parse';

/** Set at build time; without it the app has no recognition server to talk to. */
export const PHOTO_ENDPOINT = process.env.EXPO_PUBLIC_PHOTO_ENDPOINT ?? '';
/**
 * The Supabase project's publishable key, which the platform asks for before the function
 * runs. It is meant to ship in apps and is not the model API key, which stays on the server.
 */
export const SUPABASE_PUBLISHABLE_KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

const TIMEOUT_MS = 45_000;

export type PhotoError =
  | { kind: 'not_configured' }
  | { kind: 'nothing_found' }
  | { kind: 'too_large' }
  | { kind: 'rate_limited'; retryInMs: number }
  | { kind: 'network' }
  | { kind: 'server' };

export class PhotoRequestError extends Error {
  constructor(readonly error: PhotoError) {
    super(`Photo recognition: ${error.kind}`);
  }
}

export interface PhotoImage {
  base64: string;
  mimeType: string;
}

export interface PhotoClient {
  /** True for the built-in demo stand-in, whose answers are examples, not estimates. */
  readonly demo: boolean;
  /** False when the app has no recognition server to talk to; the photo entry is hidden then. */
  readonly available: boolean;
  /** Dishes on the photo; throws PhotoRequestError. */
  estimate(image: PhotoImage): Promise<PhotoEstimate>;
  /** The nutrition table printed on a package; throws PhotoRequestError. */
  readLabel(image: PhotoImage): Promise<LabelReading>;
}

interface Options {
  endpoint?: string;
  apiKey?: string;
  fetch?: typeof fetch;
  now?: () => number;
}

export function createPhotoClient({
  endpoint = PHOTO_ENDPOINT,
  apiKey = SUPABASE_PUBLISHABLE_KEY,
  fetch: fetchImpl = fetch,
  now = Date.now,
}: Options = {}): PhotoClient {
  // Each request costs money on the server; this only stops accidental repeats.
  const limiter = createRateLimiter(5, 60_000, now);

  /** POSTs a photo with its task and returns the JSON answer; throws PhotoRequestError. */
  async function send(image: PhotoImage, task: 'meal' | 'label'): Promise<unknown> {
    if (!endpoint) throw new PhotoRequestError({ kind: 'not_configured' });
    const wait = limiter.acquire();
    if (wait > 0) throw new PhotoRequestError({ kind: 'rate_limited', retryInMs: wait });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(apiKey ? { apikey: apiKey } : {}),
        },
        // A meal goes without a task, which servers from before labels also understand.
        body: JSON.stringify(
          task === 'meal' ? { image, locale: 'ru' } : { image, locale: 'ru', task },
        ),
        signal: controller.signal,
      });
    } catch {
      throw new PhotoRequestError({ kind: 'network' });
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 413) throw new PhotoRequestError({ kind: 'too_large' });
    if (res.status === 429) {
      throw new PhotoRequestError({ kind: 'rate_limited', retryInMs: 60_000 });
    }
    if (!res.ok) throw new PhotoRequestError({ kind: 'server' });
    try {
      return await res.json();
    } catch {
      throw new PhotoRequestError({ kind: 'server' });
    }
  }

  return {
    demo: false,
    available: endpoint !== '',
    async estimate(image) {
      const estimate = parsePhotoEstimate(await send(image, 'meal'));
      if (estimate.items.length === 0) throw new PhotoRequestError({ kind: 'nothing_found' });
      return estimate;
    },
    async readLabel(image) {
      const label = parseLabelReading(await send(image, 'label'));
      if (!label) throw new PhotoRequestError({ kind: 'nothing_found' });
      return label;
    },
  };
}

/**
 * Stand-in for development builds without a server, so the screens can be tried end to end.
 * Its dishes and label are named as examples and their numbers are placeholders, not food
 * data.
 */
export function createDemoPhotoClient({ delayMs = 800 }: { delayMs?: number } = {}): PhotoClient {
  return {
    demo: true,
    available: true,
    async estimate() {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      return {
        items: [
          {
            name: 'Пример: основное блюдо',
            grams: 250,
            kcal: 400,
            protein: 20,
            fat: 15,
            carbs: 45,
            confidence: 'medium',
          },
          {
            name: 'Пример: гарнир',
            grams: 150,
            kcal: 150,
            protein: 4,
            fat: 3,
            carbs: 27,
            confidence: 'low',
          },
        ],
      };
    },
    async readLabel() {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      return {
        name: 'Пример: продукт с этикетки',
        brand: null,
        per: '100g',
        servingGrams: null,
        kcal: 250,
        protein: 10,
        fat: 8,
        carbs: 33,
        fiber: 3,
        sugar: 12,
        salt: 0.5,
      };
    },
  };
}

/** The real client when a server is configured; the demo in development builds otherwise. */
export function defaultPhotoClient(): PhotoClient {
  return !PHOTO_ENDPOINT && __DEV__ ? createDemoPhotoClient() : createPhotoClient();
}
