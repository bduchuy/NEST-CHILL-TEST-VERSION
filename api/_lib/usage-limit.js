'use strict';

const DAILY_LIMIT = 100;
const TIME_ZONE = 'Asia/Ho_Chi_Minh';

class UsageLimitError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function getVietnamDayAndTtl(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type) => parts.find((item) => item.type === type).value;
  const day = part('year') + '-' + part('month') + '-' + part('day');

  // Vietnam is UTC+7. Calculate seconds until the next midnight in Vietnam.
  const vnNow = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const nextVnMidnightUtc = Date.UTC(
    vnNow.getUTCFullYear(),
    vnNow.getUTCMonth(),
    vnNow.getUTCDate() + 1,
  ) - 7 * 60 * 60 * 1000;
  const ttl = Math.max(60, Math.ceil((nextVnMidnightUtc - now.getTime()) / 1000) + 60);
  return { day, ttl };
}

async function reserveVisionRequest(imageCount = 1) {
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  // Fail closed: never call a paid AI provider if the daily guard is unavailable.
  if (!redisUrl || !redisToken) {
    throw new UsageLimitError(
      503,
      'usage_guard_not_configured',
      'Chưa cấu hình bộ đếm hạn mức miễn phí. Vui lòng cấu hình Upstash Redis trước khi đọc ảnh.',
    );
  }

  const { day, ttl } = getVietnamDayAndTtl();
  const key = 'nestchill:vision:daily:' + day;
  const increment = Math.max(1, Math.floor(Number(imageCount) || 1));
  const script = [
    "local current = tonumber(redis.call('GET', KEYS[1]) or '0')",
    'local limit = tonumber(ARGV[1])',
    'local increment = tonumber(ARGV[2])',
    'if current + increment > limit then return {0, current} end',
    "local count = redis.call('INCRBY', KEYS[1], increment)",
    "if count == increment then redis.call('EXPIRE', KEYS[1], tonumber(ARGV[3])) end",
    'return {1, count}',
  ].join('\n');

  let response;
  try {
    response = await fetch(redisUrl.replace(/\/$/, ''), {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + redisToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['EVAL', script, '1', key, String(DAILY_LIMIT), String(increment), String(ttl)]),
    });
  } catch (error) {
    throw new UsageLimitError(503, 'usage_guard_unavailable', 'Không thể kết nối bộ đếm hạn mức. Vision AI đã bị khóa để tránh vượt giới hạn miễn phí.');
  }

  let payload;
  try {
    payload = await response.json();
  } catch (_) {
    throw new UsageLimitError(503, 'usage_guard_invalid_response', 'Bộ đếm hạn mức trả về dữ liệu không hợp lệ. Vision AI đã bị khóa.');
  }

  if (!response.ok || payload.error || !Array.isArray(payload.result)) {
    throw new UsageLimitError(503, 'usage_guard_unavailable', 'Bộ đếm hạn mức không hoạt động. Vision AI đã bị khóa để tránh phát sinh chi phí.');
  }

  const [allowed, count] = payload.result.map(Number);
  if (allowed !== 1) {
    throw new UsageLimitError(
      429,
      'daily_vision_limit_reached',
      'Không đủ hạn mức: tối đa 100 ảnh/ngày (múi giờ Việt Nam). Hạn mức sẽ được đặt lại lúc 00:00.',
    );
  }

  return { used: count, limit: DAILY_LIMIT, day };
}

module.exports = { reserveVisionRequest, UsageLimitError, DAILY_LIMIT };
