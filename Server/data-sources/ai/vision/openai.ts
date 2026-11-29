import { throwIfProviderLimitError } from '@/Server/data-sources/ai/provider-limit-error.js';
import * as environment from '@/Server/environment.js';
import type { OpenAIChatResponse } from '@/Server/data-sources/ai/types.js';
import type { VisionChatOptions } from './types.js';

const OPENAI_CHAT_URL = 'https://api.openai.com/v1/chat/completions';
export const OPENAI_VISION_MODEL = 'gpt-4o';

export function isOpenAiVisionConfigured(): boolean {
  return Boolean(environment.OPENAI_API_KEY);
}

export async function chatOpenAiVision(
  options: VisionChatOptions
): Promise<string> {
  const apiKey = environment.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY is not configured');
  }

  const provider = `openai:${OPENAI_VISION_MODEL}`;
  const dataUrl = `data:${options.mime};base64,${options.image.toString('base64')}`;
  const attachment =
    options.mime === 'application/pdf'
      ? {
          type: 'file',
          file: { filename: 'attachment.pdf', file_data: dataUrl },
        }
      : { type: 'image_url', image_url: { url: dataUrl } };

  const response = await fetch(OPENAI_CHAT_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: OPENAI_VISION_MODEL,
      temperature: options.temperature ?? 0.1,
      max_tokens: options.maxTokens ?? 400,
      messages: [
        { role: 'system', content: options.system },
        {
          role: 'user',
          content: [{ type: 'text', text: options.user }, attachment],
        },
      ],
    }),
  });

  const payload = (await response.json()) as OpenAIChatResponse;

  if (!response.ok) {
    const message =
      payload.error?.message ??
      payload.error?.code ??
      `OpenAI vision HTTP ${response.status}`;
    throwIfProviderLimitError(message, provider);
    throw new Error(message);
  }

  const text = payload.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new Error('OpenAI vision returned no text');
  }

  return text;
}
