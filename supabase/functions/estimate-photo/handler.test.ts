// Run with: deno test supabase/functions/estimate-photo
import { assertEquals, assertExists } from '@std/assert';
import Anthropic from '@anthropic-ai/sdk';
import type {
  BetaMessage,
  MessageCreateParamsNonStreaming,
} from '@anthropic-ai/sdk/resources/beta/messages/messages';

import { MAX_BASE64_CHARS } from './estimate.ts';
import { createHandler, type HandlerOptions, type MessageCreator } from './handler.ts';

const PHOTO = 'AAAABBBBCCCCDDDD';
const ANSWER = {
  items: [
    {
      name: 'Гречка отварная',
      grams: 180.4,
      kcal: 198.2,
      protein: 7.62,
      fat: 2,
      carbs: 38,
      confidence: 'medium',
    },
  ],
};

const reply = (fields: Partial<BetaMessage>) =>
  ({
    model: 'claude-opus-5-5',
    stop_reason: 'end_turn',
    stop_details: null,
    content: [],
    usage: {},
    ...fields,
  }) as unknown as BetaMessage;

const textReply = (text: string) => reply({ content: [{ type: 'text', text, citations: null }] });

function setup(answer: (params: MessageCreateParamsNonStreaming, signal?: AbortSignal) => unknown) {
  const calls: MessageCreateParamsNonStreaming[] = [];
  const messages: MessageCreator = {
    create: async (params, options) => {
      calls.push(params);
      return (await answer(params, options?.signal)) as BetaMessage;
    },
  };
  const logs: string[] = [];
  const options: HandlerOptions = {
    messages,
    model: 'claude-opus-5-5',
    effort: 'low',
    log: (message) => logs.push(message),
  };
  return {
    calls,
    logs,
    handler: (extra: Partial<HandlerOptions> = {}) => createHandler({ ...options, ...extra }),
  };
}

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('https://example.test/estimate-photo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

const photoBody = (mimeType = 'image/jpeg') => ({
  image: { base64: PHOTO, mimeType },
  locale: 'ru',
});

Deno.test('answers with the estimate in the app contract', async () => {
  const { calls, handler } = setup(() => textReply(JSON.stringify(ANSWER)));
  const res = await handler()(post(photoBody()));
  assertEquals(res.status, 200);
  assertEquals(await res.json(), {
    items: [
      {
        name: 'Гречка отварная',
        grams: 180,
        kcal: 198,
        protein: 7.6,
        fat: 2,
        carbs: 38,
        confidence: 'medium',
      },
    ],
  });

  const params = calls[0];
  assertExists(params);
  assertEquals(params.model, 'claude-opus-5-5');
  assertEquals(params.output_config?.effort, 'low');
  assertEquals(params.output_config?.format?.type, 'json_schema');
  assertEquals(params.fallbacks, 'default');
  assertEquals(params.betas, ['server-side-fallback-2026-07-01']);
  const content = params.messages[0]?.content;
  if (!Array.isArray(content)) throw new Error('expected content blocks');
  assertEquals(content[0], {
    type: 'image',
    source: { type: 'base64', media_type: 'image/jpeg', data: PHOTO },
  });
});

Deno.test('reads only the answer after a switch to a fallback model', async () => {
  const { handler } = setup(() =>
    reply({
      content: [
        { type: 'text', text: '{"items": [', citations: null },
        { type: 'fallback', from: { model: 'claude-opus-5-5' }, to: { model: 'claude-opus-5' } },
        { type: 'text', text: JSON.stringify(ANSWER), citations: null },
      ] as unknown as BetaMessage['content'],
    }),
  );
  const res = await handler()(post(photoBody()));
  assertEquals(res.status, 200);
  assertEquals((await res.json()).items.length, 1);
});

Deno.test('rejects bad requests before calling the model', async () => {
  const { calls, handler } = setup(() => textReply(JSON.stringify(ANSWER)));
  const h = handler();
  assertEquals((await h(new Request('https://example.test/', { method: 'GET' }))).status, 405);
  assertEquals((await h(post('{not json'))).status, 400);
  assertEquals((await h(post({ image: {} }))).status, 400);
  assertEquals((await h(post(photoBody('image/heic')))).status, 415);
  const huge = { image: { base64: 'A'.repeat(MAX_BASE64_CHARS + 4), mimeType: 'image/jpeg' } };
  assertEquals((await h(post(huge))).status, 413);
  assertEquals((await h(post(photoBody(), { 'Content-Length': String(20_000_000) }))).status, 413);
  assertEquals(calls.length, 0);
});

Deno.test('turns a refusal into an empty list', async () => {
  const { logs, handler } = setup(() =>
    reply({
      stop_reason: 'refusal',
      stop_details: { category: null } as BetaMessage['stop_details'],
    }),
  );
  const res = await handler()(post(photoBody()));
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { items: [], refused: true });
  assertEquals(logs, ['refused']);
});

Deno.test('reports an unusable answer as a server error', async () => {
  const cut = setup(() => reply({ stop_reason: 'max_tokens' }));
  assertEquals((await cut.handler()(post(photoBody()))).status, 502);
  const garbled = setup(() => textReply('Here is the estimate'));
  assertEquals((await garbled.handler()(post(photoBody()))).status, 502);
});

Deno.test('maps model API errors to statuses the app understands', async () => {
  const cases: [unknown, number][] = [
    [new Anthropic.RateLimitError(429, undefined, 'slow down', new Headers()), 429],
    [new Anthropic.BadRequestError(400, undefined, 'bad image', new Headers()), 422],
    [new Anthropic.AuthenticationError(401, undefined, 'no key', new Headers()), 500],
    [new Anthropic.InternalServerError(529, undefined, 'overloaded', new Headers()), 503],
    [new Anthropic.APIConnectionTimeoutError(), 504],
    [new Error('boom'), 500],
  ];
  for (const [error, status] of cases) {
    const { handler } = setup(() => {
      throw error;
    });
    assertEquals((await handler()(post(photoBody()))).status, status, String(error));
  }
});

Deno.test('gives up at the deadline', async () => {
  const { handler } = setup(
    (_params, signal) =>
      new Promise((_resolve, reject) => {
        assertExists(signal);
        signal.addEventListener('abort', () => reject(new Anthropic.APIUserAbortError()));
      }),
  );
  const res = await handler({ deadlineMs: 5 })(post(photoBody()));
  assertEquals(res.status, 504);
});

Deno.test('limits requests per caller', async () => {
  const { handler } = setup(() => textReply(JSON.stringify(ANSWER)));
  const h = handler({ perMinute: 2, now: () => 1_000 });
  const from = (ip: string) => post(photoBody(), { 'X-Forwarded-For': `${ip}, 10.0.0.1` });
  assertEquals((await h(from('1.1.1.1'))).status, 200);
  assertEquals((await h(from('1.1.1.1'))).status, 200);
  assertEquals((await h(from('1.1.1.1'))).status, 429);
  assertEquals((await h(from('2.2.2.2'))).status, 200);
});
