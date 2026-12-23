'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { generateVisionJSON } = require('../api/_lib/vision');

const ENV_KEYS = [
  'AI_FREE_PROVIDERS', 'GEMINI_API_KEY', 'GEMINI_MODEL',
  'GEMINI_FALLBACK_MODEL', 'GROQ_API_KEY',
  'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN',
];
const options = {
  images: [{ mediaType: 'image/png', data: 'aW1hZ2U=' }],
  systemPrompt: 'test', userText: 'test',
  responseSchema: { type: 'OBJECT' }, maxOutputTokens: 10, task: 'order',
};
async function withEnvironment(values, fetchMock, run) {
  const previous = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  const originalFetch = global.fetch;
  for (const key of ENV_KEYS) {
    if (Object.hasOwn(values, key)) process.env[key] = values[key];
    else delete process.env[key];
  }
  global.fetch = fetchMock;
  try { return await run(); }
  finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    global.fetch = originalFetch;
  }
}
function response(status, body) {
  return {
    ok: status >= 200 && status < 300, status, statusText: 'test',
    text: async () => JSON.stringify(body),
  };
}

test('legacy configuration: configured Gemini works when AI_FREE_PROVIDERS is unset', async () => {
  let requests = 0;
  await withEnvironment(
    { GEMINI_API_KEY: 'test-key' },
    async () => {
      requests += 1;
      return response(200, { candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }], modelVersion: 'gemini-3.6-flash' });
    },
    async () => {
      const result = await generateVisionJSON(options);
      assert.equal(result.provider, 'gemini');
      assert.equal(result.data.ok, true);
      assert.equal(requests, 1);
    },
  );
});

test('an explicitly configured AI_FREE_PROVIDERS allowlist is still respected', async () => {
  const requests = [];
  await withEnvironment(
    { AI_FREE_PROVIDERS: 'groq', GEMINI_API_KEY: 'gemini-key', GEMINI_MODEL: 'not-allowed-because-disabled', GROQ_API_KEY: 'groq-key' },
    async (url) => {
      requests.push(String(url));
      return response(200, { choices: [{ message: { content: '{"ok":true}' } }] });
    },
    async () => {
      const result = await generateVisionJSON(options);
      assert.equal(result.provider, 'groq');
      assert.equal(requests.length, 1);
      assert.match(requests[0], /api\.groq\.com/);
    },
  );
});

test('quota from Gemini falls through to the configured next provider', async () => {
  const requests = [];
  await withEnvironment(
    { GEMINI_API_KEY: 'gemini-key', GROQ_API_KEY: 'groq-key' },
    async (url) => {
      requests.push(String(url));
      if (String(url).includes('generativelanguage.googleapis.com')) {
        return response(429, { error: { message: 'resource exhausted: quota exceeded' } });
      }
      return response(200, { choices: [{ message: { content: '{"ok":true}' } }] });
    },
    async () => {
      const result = await generateVisionJSON(options);
      assert.equal(result.provider, 'groq');
      assert.equal(result.fallback, true);
      assert.equal(requests.filter((url) => url.includes('generativelanguage.googleapis.com')).length, 2);
      assert.match(requests[2], /api\.groq\.com/);
    },
  );
});
