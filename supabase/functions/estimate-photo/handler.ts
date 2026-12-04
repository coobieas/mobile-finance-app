import Anthropic from '@anthropic-ai/sdk';
import type {
  BetaMessage,
  MessageCreateParamsNonStreaming,
} from '@anthropic-ai/sdk/resources/beta/messages/messages';

import {
  createCallerLimiter,
  ESTIMATE_SCHEMA,
  LABEL_SCHEMA,
  LABEL_SYSTEM_PROMPT,
  LABEL_USER_PROMPT,
  MAX_BODY_BYTES,
  parseRequest,
  type PhotoTask,
  SYSTEM_PROMPT,
  toEstimate,
  toLabel,
  userPrompt,
} from './estimate.ts';

export type Effort = 'low' | 'medium' | 'high';

/** The one SDK method the function uses, so tests can pass a stand-in. */
export interface MessageCreator {
  create(
    params: MessageCreateParamsNonStreaming,
    options?: { signal?: AbortSignal },
  ): Promise<BetaMessage>;
}

export interface HandlerOptions {
  messages: MessageCreator;
  model: string;
  effort: Effort;
  /** The app gives up after 45 s, so the model call is cut off before that. */
  deadlineMs?: number;
  /** Requests per caller per minute within one function instance. */
  perMinute?: number;
  now?: () => number;
  log?: (message: string, details?: Record<string, unknown>) => void;
}

/** What the model is asked for each task, and how its answer becomes the response body. */
const TASK_SETUP: Record<
  PhotoTask,
  {
    schema: Record<string, unknown>;
    system: string;
    prompt: (locale: string) => string;
    parse: (text: string) => unknown;
    /** The body for a declined photo: nothing found. */
    refused: Record<string, unknown>;
  }
> = {
  meal: {
    schema: ESTIMATE_SCHEMA,
    system: SYSTEM_PROMPT,
    prompt: userPrompt,
    parse: toEstimate,
    refused: { items: [], refused: true },
  },
  label: {
    schema: LABEL_SCHEMA,
    system: LABEL_SYSTEM_PROMPT,
    prompt: () => LABEL_USER_PROMPT,
    parse: toLabel,
    refused: { label: null, refused: true },
  },
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });

/**
 * POST { image: { base64, mimeType }, locale, task } → { items: [...] } for a meal, or
 * { label: {...} | null } for a package label, in the app's contract. The status codes are
 * the ones the app tells apart: 413 too large, 429 slow down, any other failure is a server
 * problem. A refusal comes back as nothing found.
 */
export function createHandler({
  messages,
  model,
  effort,
  deadlineMs = 40_000,
  perMinute = 10,
  now = Date.now,
  log = (message, details) => console.log(message, details ?? ''),
}: HandlerOptions): (req: Request) => Promise<Response> {
  const limiter = createCallerLimiter(perMinute, 60_000, now);

  return async (req) => {
    if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

    const length = Number(req.headers.get('content-length') ?? '0');
    if (length > MAX_BODY_BYTES) return json(413, { error: 'too_large' });

    const caller = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    if (!limiter.take(caller)) return json(429, { error: 'rate_limited' });

    let body: unknown;
    try {
      const text = await req.text();
      if (text.length > MAX_BODY_BYTES) return json(413, { error: 'too_large' });
      body = JSON.parse(text);
    } catch {
      return json(400, { error: 'invalid_json' });
    }
    const parsed = parseRequest(body);
    if (!parsed.ok) return json(parsed.status, { error: parsed.error });
    const { image, locale, task } = parsed.request;
    const setup = TASK_SETUP[task];

    // Stop paying for an answer nobody waits for: the deadline, or the app hanging up.
    const signal = AbortSignal.any([req.signal, AbortSignal.timeout(deadlineMs)]);
    let message: BetaMessage;
    try {
      message = await messages.create(
        {
          model,
          max_tokens: 8_000,
          // Thinking is always on for this model; effort sets its depth. Portions are rough
          // estimates the person corrects anyway, and copying a label needs no long
          // reasoning, so a quick answer matters more.
          output_config: {
            effort,
            format: { type: 'json_schema', schema: setup.schema },
          },
          // If the model's safety checks decline the photo, the API retries it on the model
          // Anthropic recommends for that case, within the same call.
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          system: setup.system,
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'image',
                  source: { type: 'base64', media_type: image.mediaType, data: image.data },
                },
                { type: 'text', text: setup.prompt(locale) },
              ],
            },
          ],
        },
        { signal },
      );
    } catch (error) {
      return failure(error, log);
    }

    if (message.stop_reason === 'refusal') {
      log('refused', { category: message.stop_details?.category ?? null, model: message.model });
      return json(200, setup.refused);
    }
    if (message.stop_reason === 'max_tokens') {
      log('answer cut off', { usage: message.usage });
      return json(502, { error: 'incomplete' });
    }
    // Without streaming a declined partial answer is left out, but only text after the last
    // switch to a fallback model would belong to the final answer anyway.
    const lastSwitch = message.content.findLastIndex((block) => block.type === 'fallback');
    const text = message.content
      .slice(lastSwitch + 1)
      .map((block) => (block.type === 'text' ? block.text : ''))
      .join('');
    const answer = setup.parse(text);
    if (!answer) {
      log('unexpected answer', { stop_reason: message.stop_reason, task });
      return json(502, { error: 'bad_answer' });
    }
    return json(200, answer);
  };
}

function failure(error: unknown, log: NonNullable<HandlerOptions['log']>): Response {
  if (error instanceof Anthropic.APIUserAbortError) {
    return json(504, { error: 'timeout' });
  }
  if (error instanceof Anthropic.RateLimitError) {
    return json(429, { error: 'rate_limited' });
  }
  if (error instanceof Anthropic.BadRequestError) {
    // Most often an image the model API cannot decode.
    log('model API rejected the request', { message: error.message });
    return json(422, { error: 'bad_image' });
  }
  if (error instanceof Anthropic.AuthenticationError) {
    log('ANTHROPIC_API_KEY is missing or wrong');
    return json(500, { error: 'misconfigured' });
  }
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return json(504, { error: 'timeout' });
  }
  if (error instanceof Anthropic.APIError) {
    log('model API error', { status: error.status, message: error.message });
    return json(503, { error: 'unavailable' });
  }
  log('unexpected error', { error: String(error) });
  return json(500, { error: 'internal' });
}
