import { throwIfProviderLimitError } from '@/Server/data-sources/ai/provider-limit-error.js';
import * as environment from '@/Server/environment.js';

/**
 * Paid last-resort image models. Each has its own quota in AI Studio.
 */
export const GEMINI_IMAGE_MODELS = ['gemini-2.5-flash-image'];

interface GeminiPart {
  text?: string;
  inlineData?: {
    mimeType?: string;
    data?: string;
  };
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: GeminiPart[] };
  }>;
  error?: { message?: string; status?: string; code?: number };
}

/**
 * Paid last resort - Gemini Developer API image models have no free tier.
 * Only runs when GEMINI_API_KEY is set.
 */
export function isGeminiImageConfigured(): boolean {
  return Boolean(environment.GEMINI_API_KEY);
}

export async function generateImageGemini(
  prompt: string,
  model: string,
  imageConfig?: { aspectRatio?: string; imageSize?: string }
): Promise<Buffer> {
  const apiKey = environment.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured');
  }

  const provider = `gemini:${model}`;
  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent` +
    `?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
        ...(imageConfig ? { imageConfig } : {}),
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

  const parts = payload.candidates?.[0]?.content?.parts ?? [];
  const imagePart = parts.find((part) => {
    return part.inlineData?.data;
  });
  const data = imagePart?.inlineData?.data;
  if (!data) {
    throw new Error('Gemini returned no image data');
  }

  return Buffer.from(data, 'base64');
}
