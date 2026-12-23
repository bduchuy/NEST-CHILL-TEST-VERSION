'use strict';

const DEFAULT_GEMINI_MODEL = 'gemini-3.6-flash';
const DEFAULT_GEMINI_FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_GROQ_MODEL = 'qwen/qwen3.8-27b';
const DEFAULT_CLOUDFLARE_MODEL = '@cf/meta/llama-3.2-11b-vision-instruct';
const FREE_PROVIDER_NAMES = ['gemini', 'groq', 'cloudflare'];

// Optional application allowlist. An unset/empty value preserves the pre-allowlist behavior.
function getAllowedFreeProviders() {
  const raw = String(process.env.AI_FREE_PROVIDERS || '').trim();
  if (!raw) return null;
  const configured = raw.split(',').map((name) => name.trim().toLowerCase()).filter(Boolean);
  return FREE_PROVIDER_NAMES.filter((name) => configured.includes(name));
}

class VisionError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function parseJsonText(value) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Model returned an empty response.');
  const text = value.trim().replace(/^\u0060{3}(?:json)?\s*/i, '').replace(/\s*\u0060{3}$/, '');
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Model response is not a JSON object.');
  return parsed;
}

async function requestJson(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const raw = await response.text();
    let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch (_) {}
    if (!response.ok) {
      const detail = data && data.error ? (typeof data.error === 'string' ? data.error : JSON.stringify(data.error)) : raw.slice(0, 300);
      const error = new Error(String(response.status) + ': ' + (detail || response.statusText));
      error.status = response.status;
      throw error;
    }
    if (!data) throw new Error('Provider returned invalid JSON.');
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function toJsonSchema(schema) {
  const typeMap = { OBJECT: 'object', ARRAY: 'array', STRING: 'string', NUMBER: 'number', INTEGER: 'integer', BOOLEAN: 'boolean' };
  const out = {};
  if (schema && schema.type) out.type = typeMap[schema.type] || schema.type.toLowerCase();
  if (schema && schema.description) out.description = schema.description;
  if (schema && Array.isArray(schema.enum)) out.enum = schema.enum;
  if (schema && schema.properties) {
    out.properties = {};
    for (const [key, value] of Object.entries(schema.properties)) out.properties[key] = toJsonSchema(value);
  }
  if (schema && Array.isArray(schema.required)) out.required = schema.required;
  if (schema && schema.items) out.items = toJsonSchema(schema.items);
  return out;
}

function schemaInstruction(schema) {
  return '\n\nOutput JSON schema (follow this structure exactly):\n' + JSON.stringify(toJsonSchema(schema));
}

function imageDataUrl(image) {
  return 'data:' + image.mediaType + ';base64,' + image.data;
}

async function callGemini({ images, systemPrompt, userText, responseSchema, maxOutputTokens, timeoutMs, modelOverride }) {
  const key = process.env.GEMINI_API_KEY;
  const requestedModel = modelOverride || process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const freeGeminiModels = ['gemini-3.6-flash', 'gemini-3.5-flash-lite'];
  if (!freeGeminiModels.includes(requestedModel)) {
    throw new VisionError(400, 'gemini_model_not_allowlisted', 'Model Gemini này không nằm trong danh sách model Free Tier được cho phép.');
  }
  const model = requestedModel;
  const parts = images.map((img) => ({ inlineData: { mimeType: img.mediaType, data: img.data } }));
  parts.push({ text: userText });
  const generationConfig = {
    temperature: 0,
    maxOutputTokens,
    responseMimeType: 'application/json',
    responseSchema,
  };
  if (/^gemini-2\.5-flash/.test(model)) generationConfig.thinkingConfig = { thinkingBudget: 0 };

  const data = await requestJson(
    'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts }],
        generationConfig,
      }),
    },
    timeoutMs,
  );

  const candidate = Array.isArray(data.candidates) ? data.candidates[0] : null;
  if (candidate && candidate.finishReason === 'MAX_TOKENS') throw new Error('Gemini output was truncated by the token limit.');
  const text = candidate && candidate.content && Array.isArray(candidate.content.parts)
    ? candidate.content.parts.map((part) => part.text || '').join('').trim()
    : '';
  return {
    data: parseJsonText(text),
    provider: 'gemini',
    model: data.modelVersion || model,
    usage: data.usageMetadata ? {
      input_tokens: data.usageMetadata.promptTokenCount,
      output_tokens: data.usageMetadata.candidatesTokenCount,
    } : undefined,
  };
}

async function callGroq({ images, systemPrompt, userText, responseSchema, maxOutputTokens, timeoutMs }) {
  if (images.length > 3) throw new VisionError(400, 'provider_image_limit', 'Groq Vision nhận tối đa 3 ảnh mỗi yêu cầu.');
  const model = process.env.GROQ_VISION_MODEL || DEFAULT_GROQ_MODEL;
  const content = [{ type: 'text', text: systemPrompt + schemaInstruction(responseSchema) + '\n\n' + userText + '\n\nChỉ trả về một JSON object hợp lệ, không thêm markdown.' }];
  for (const img of images) content.push({ type: 'image_url', image_url: { url: imageDataUrl(img) } });

  const data = await requestJson('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + process.env.GROQ_API_KEY },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content }],
      temperature: 0,
      max_completion_tokens: maxOutputTokens,
      response_format: { type: 'json_object' },
      stream: false,
    }),
  }, timeoutMs);

  const message = data.choices && data.choices[0] && data.choices[0].message;
  return {
    data: parseJsonText(message && message.content),
    provider: 'groq',
    model,
    usage: data.usage ? {
      input_tokens: data.usage.prompt_tokens,
      output_tokens: data.usage.completion_tokens,
    } : undefined,
  };
}

async function callCloudflare({ images, systemPrompt, userText, responseSchema, maxOutputTokens, timeoutMs }) {
  if (images.length !== 1) throw new VisionError(400, 'provider_image_limit', 'Cloudflare Llama Vision hiện được cấu hình dự phòng cho một ảnh mỗi yêu cầu.');
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const model = process.env.CLOUDFLARE_VISION_MODEL || DEFAULT_CLOUDFLARE_MODEL;
  const data = await requestJson(
    'https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(accountId) + '/ai/run/' + model,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + process.env.CLOUDFLARE_API_TOKEN },
      body: JSON.stringify({
        messages: [
          { role: 'system', content: systemPrompt + schemaInstruction(responseSchema) + '\n\nChỉ trả về JSON hợp lệ.' },
          { role: 'user', content: userText },
        ],
        image: imageDataUrl(images[0]),
        max_tokens: maxOutputTokens,
        temperature: 0,
      }),
    },
    timeoutMs,
  );
  const response = data.result && (data.result.response || data.result.output);
  return { data: parseJsonText(response), provider: 'cloudflare', model, usage: undefined };
}

function shouldTryGeminiFallback(error) {
  const status = Number(error && error.status) || 0;
  // Same API key cannot fix authentication/permission or malformed-request errors.
  if ([400, 401, 403].includes(status) || (error && error.code === 'gemini_model_not_allowlisted')) return false;
  // Retry the alternate model for quota, model availability, transient upstream,
  // network/timeout, or malformed model-output failures.
  return status === 0 || status === 404 || status === 408 || status === 429 || status >= 500;
}

async function generateVisionJSON(options) {
  const { images, task } = options;
  const configured = {
    gemini: Boolean(process.env.GEMINI_API_KEY),
    groq: Boolean(process.env.GROQ_API_KEY),
    cloudflare: Boolean(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN),
  };
  // Provider order is intentionally fixed: Gemini -> Groq -> Cloudflare.
  const order = ['gemini', 'groq', 'cloudflare'];
  const allowedFreeProviders = getAllowedFreeProviders();
  const available = order.filter((name) => configured[name] &&
    (!allowedFreeProviders || allowedFreeProviders.includes(name)));
  if (!available.length) {
    const hasAnyKey = Object.values(configured).some(Boolean);
    throw new VisionError(hasAnyKey ? 503 : 500,
      hasAnyKey ? 'no_allowed_provider_configured' : 'server_not_configured',
      hasAnyKey
        ? 'Không có provider nào vừa được cấu hình API key vừa nằm trong AI_FREE_PROVIDERS. Hãy kiểm tra allowlist hoặc bỏ trống biến này để dùng cấu hình tương thích cũ.'
        : 'Chưa cấu hình API Vision. Hãy thêm ít nhất một trong các khóa GEMINI_API_KEY, GROQ_API_KEY hoặc cặp CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN.');
  }

  const allowedGeminiModels = ['gemini-3.6-flash', 'gemini-3.5-flash-lite'];
  const primaryGeminiModel = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const fallbackGeminiModel = process.env.GEMINI_FALLBACK_MODEL || DEFAULT_GEMINI_FALLBACK_MODEL;
  if (configured.gemini && (!allowedFreeProviders || allowedFreeProviders.includes('gemini')) &&
      (!allowedGeminiModels.includes(primaryGeminiModel) ||
      !allowedGeminiModels.includes(fallbackGeminiModel))) {
    throw new VisionError(500, 'gemini_model_not_allowlisted',
      'Cấu hình GEMINI_MODEL hoặc GEMINI_FALLBACK_MODEL không nằm trong allowlist: gemini-3.6-flash, gemini-3.5-flash-lite.');
  }
  const geminiModels = [...new Set([primaryGeminiModel, fallbackGeminiModel])];

  // Budget for up to four sequential attempts (2 Gemini models + Groq + Cloudflare)
  // while staying below api/parse-order.js (30s) and api/parse-menu.js (60s).
  const timeoutMs = task === 'menu' ? 12000 : 6000;
  const errors = [];
  for (const provider of available) {
    const args = { ...options, timeoutMs };
    if (provider === 'gemini') {
      for (let modelIndex = 0; modelIndex < geminiModels.length; modelIndex += 1) {
        const model = geminiModels[modelIndex];
        try {
          const result = await callGemini({ ...args, modelOverride: model });
          return {
            ...result,
            fallback: provider !== available[0] || modelIndex > 0,
            model_fallback: modelIndex > 0,
          };
        } catch (error) {
          const status = Number(error && error.status) || 0;
          const entry = {
            provider,
            model,
            status,
            code: error && error.code,
            message: String(error && error.message || error).slice(0, 240),
          };
          errors.push(entry);
          console.warn('[vision] Gemini model failed for ' + task + ':', entry);
          if (modelIndex === 0 && geminiModels.length > 1 && shouldTryGeminiFallback(error)) {
            continue;
          }
          break;
        }
      }
      continue;
    }

    try {
      let result;
      if (provider === 'groq') result = await callGroq(args);
      else result = await callCloudflare(args);
      return { ...result, fallback: provider !== available[0], model_fallback: false };
    } catch (error) {
      const status = Number(error && error.status) || 0;
      const entry = {
        provider,
        status,
        code: error && error.code,
        message: String(error && error.message || error).slice(0, 240),
      };
      errors.push(entry);
      console.warn('[vision] provider failed for ' + task + ':', entry);
    }
  }

  const allRateLimited = errors.length > 0 && errors.every((entry) => entry.status === 429);
  const timedOut = errors.length > 0 && errors.every((entry) => /abort|timed out/i.test(entry.message));
  const last = errors[errors.length - 1] || {};
  throw new VisionError(
    allRateLimited ? 429 : timedOut ? 504 : 503,
    allRateLimited ? 'rate_limited' : timedOut ? 'upstream_timeout' : 'vision_unavailable',
    allRateLimited
      ? 'Các nhà cung cấp Vision AI đã chạm giới hạn miễn phí. Vui lòng thử lại sau khi quota được làm mới.'
      : timedOut
        ? 'Các nhà cung cấp Vision AI phản hồi quá lâu. Hãy thử lại hoặc giảm số lượng/kích thước ảnh.'
        : 'Không thể đọc ảnh bằng Vision AI (' + (last.provider || 'provider') + '). Hãy kiểm tra API key, model và quota.',
  );
}
module.exports = { generateVisionJSON, VisionError };
