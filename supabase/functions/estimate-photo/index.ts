// Supabase Edge Function: estimates the dishes on a meal photo for the app's photo screen.
// Deploy and configuration steps are in the README ("Сервер распознавания фото").
import Anthropic from '@anthropic-ai/sdk';

import { createHandler, type Effort } from './handler.ts';

const EFFORTS: readonly Effort[] = ['low', 'medium', 'high'];
const effort = Deno.env.get('PHOTO_EFFORT') as Effort | undefined;

// The key is a Supabase secret and never leaves the server.
const anthropic = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') });

Deno.serve(
  createHandler({
    messages: anthropic.beta.messages,
    model: Deno.env.get('PHOTO_MODEL') || 'claude-opus-5-5',
    effort: effort && EFFORTS.includes(effort) ? effort : 'low',
  }),
);
