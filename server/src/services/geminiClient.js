'use strict';
/**
 * Thin wrapper around the Gemini REST API (plain fetch, no SDK, so it is easy to read and to mock in tests).
 * Shared safety features for ALL AI features:
 *   - hard timeout (AI must never hang a request)
 *   - circuit breaker: after a 429/5xx we stop calling for a while (60s, doubling up to 15 min)
 *   - JSON-only answers
 * Every caller must have a non-AI fallback, because this can be unavailable at any time.
 */
const env = require('../config/env');
const logger = require('../utils/logger');

class GeminiError extends Error {
  constructor(message, flags = {}) {
    super(message);
    this.name = 'GeminiError';
    Object.assign(this, flags); // blocked, timeout, status, notConfigured, cooling
  }
}

let blockedUntil = 0;
let consecutiveFailures = 0;

const isConfigured = () => Boolean(env.gemini.apiKey);
const isAvailable = () => isConfigured() && Date.now() >= blockedUntil;
const resetBreaker = () => {
  blockedUntil = 0;
  consecutiveFailures = 0;
};

function tripBreaker(status) {
  consecutiveFailures += 1;
  const cooldown = Math.min(60_000 * 2 ** (consecutiveFailures - 1), 15 * 60_000);
  blockedUntil = Date.now() + cooldown;
  logger.warn(`[gemini] HTTP ${status}: pausing AI calls for ${Math.round(cooldown / 1000)}s`);
}

function parseJsonLoose(text) {
  const cleaned = String(text).replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch (_) {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw new GeminiError('Gemini returned text that is not JSON');
  }
}

async function generateJson({ system, prompt, timeoutMs = env.gemini.timeoutMs, temperature = 0.2, maxOutputTokens = 1024 }) {
  if (!isConfigured()) throw new GeminiError('Gemini is not configured', { notConfigured: true });
  if (Date.now() < blockedUntil) throw new GeminiError('Gemini is cooling down', { cooling: true });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.gemini.model)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.gemini.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature, maxOutputTokens, responseMimeType: 'application/json' },
        }),
        signal: controller.signal,
      }
    );
    if (!res.ok) {
      if (res.status === 429 || res.status >= 500) tripBreaker(res.status);
      throw new GeminiError(`Gemini HTTP ${res.status}`, { status: res.status });
    }
    const data = await res.json();
    const candidate = data.candidates && data.candidates[0];
    if ((data.promptFeedback && data.promptFeedback.blockReason) || (candidate && candidate.finishReason === 'SAFETY')) {
      throw new GeminiError('Blocked by Gemini safety filter', { blocked: true });
    }
    const text = candidate && candidate.content && candidate.content.parts
      ? candidate.content.parts.map((p) => p.text || '').join('')
      : '';
    if (!text) throw new GeminiError('Gemini returned an empty answer');
    const parsed = parseJsonLoose(text);
    consecutiveFailures = 0;
    return parsed;
  } catch (err) {
    if (err.name === 'AbortError') throw new GeminiError('Gemini timed out', { timeout: true });
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { generateJson, isConfigured, isAvailable, resetBreaker, GeminiError, parseJsonLoose };
