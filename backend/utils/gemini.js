'use strict';

/** Minimal Gemini generateContent client (text + vision). Server-side only. */

function hasGeminiKey() {
  return Boolean(process.env.GEMINI_API_KEY);
}

async function geminiGenerate({ system, parts, temperature = 0.4, maxOutputTokens = 600, timeoutMs = 20000 }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY not set');
  const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          contents: [{ role: 'user', parts }],
          generationConfig: { temperature, maxOutputTokens },
        }),
      },
    );
    if (!response.ok) throw new Error(`Gemini API responded ${response.status}`);
    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '').join('').trim();
    if (!text) throw new Error('Gemini returned an empty response');
    return text;
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = { hasGeminiKey, geminiGenerate };
