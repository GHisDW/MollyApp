#!/usr/bin/env node
/**
 * Manual Provider Integration Test (NOT run in CI).
 * Usage:
 *   GEMINI_API_KEY=... node tests/manual-provider-check.mjs
 *   GROQ_API_KEY=... node tests/manual-provider-check.mjs
 */
import { getProviderAdapter } from '../packages/provider-registry/src/index.js';

async function main() {
  if (process.env.GEMINI_API_KEY) {
    const gemini = getProviderAdapter('google-gemini');
    const res = await gemini.validateAndDiscover({ apiKey: process.env.GEMINI_API_KEY }, 'manual-gemini');
    console.log('[Gemini]', res.validation);
  }
  if (process.env.GROQ_API_KEY) {
    const groq = getProviderAdapter('groq');
    const res = await groq.validateAndDiscover({ apiKey: process.env.GROQ_API_KEY }, 'manual-groq');
    console.log('[Groq]', res.validation);
  }
  if (!process.env.GEMINI_API_KEY && !process.env.GROQ_API_KEY) {
    console.log('Set GEMINI_API_KEY or GROQ_API_KEY to run manual live provider verification.');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
