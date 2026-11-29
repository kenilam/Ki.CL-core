import { throwIfProviderLimitError } from '@/Server/data-sources/ai/provider-limit-error.js';
import * as environment from '@/Server/environment.js';
import type {
  GeminiResponse,
  TextChatOptions,
} from '@/Server/data-sources/ai/types.js';

/**
 * Quality → capacity within Google (last org in the text pipeline).
 * Each model has its own RPM/TPM/RPD in AI Studio.
 */
export const GEMINI_TEXT_MODELS = [
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
];

export function isGeminiTextConfigured(): boolean {
  return Boolean(environment.GEMINI_API_KEY);
}

export async function chatGemini(
  options: TextChatOptions & { model: string }
): Promise<string> {
  const apiKey = environment.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured');
  }

  const { model } = options;
  const provider = `gemini:${model}`;
  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent` +
    `?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: options.system }],
      },
      contents: [{ parts: [{ text: options.user }] }],
      generationConfig: {
        temperature: options.temperature ?? 0.4,
        maxOutputTokens: options.maxTokens ?? 120,
      },
    }),
  });

  const payload = (await response.json()) as GeminiResponse;

  if (!response.ok) {
    const message =
      payload.error?.message ??
      payload.error?.status ??
      `Gemini HTTP ${response.status}`;
    throwIfProviderLimitError(message, provider);
    throw new Error(message);
  }

  const text = payload.candidates?.[0]?.content?.parts
    ?.map((part) => {
      return part.text ?? '';
    })
    .join('')
    .trim();

  if (!text) {
    throw new Error('Gemini returned no text');
  }

  return text.replace(/^["']|["']$/g, '');
}

export async function generateDescriptionGemini(
  prompt: string,
  model: string
): Promise<string> {
  return chatGemini({
    model,
    system:
      'You write concise, accurate natural-history blurbs. Reply with the description only.',
    user: prompt,
    maxTokens: 120,
    temperature: 0.4,
  });
}
