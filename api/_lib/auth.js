'use strict';

/**
 * Chỉ cho tài khoản thuộc quán gọi API đọc ảnh.
 * Kiểm tra token đăng nhập Supabase và tư cách thành viên (bảng shop_members, có RLS).
 * URL và publishable key là thông tin công khai, đổi được bằng SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY.
 */
const DEFAULT_URL = 'https://vycnelvtynposseqshof.supabase.co';
const DEFAULT_KEY = 'sb_publishable_1oJfL5sWBC84elyPwsRVPA_Y1IHqT_m';

const deny = (status, code, message) => ({ ok: false, status, code, message });

async function requireShopMember(req) {
  const header = String((req.headers && req.headers.authorization) || '');
  const match = /^Bearer\s+([A-Za-z0-9._-]+)$/i.exec(header);
  if (!match) return deny(401, 'unauthorized', 'Vui lòng đăng nhập để dùng chức năng đọc ảnh.');

  const url = process.env.SUPABASE_URL || DEFAULT_URL;
  const headers = {
    apikey: process.env.SUPABASE_PUBLISHABLE_KEY || DEFAULT_KEY,
    authorization: 'Bearer ' + match[1],
  };
  const unavailable = deny(503, 'auth_unavailable', 'Không kiểm tra được đăng nhập. Vui lòng thử lại.');
  try {
    // PostgREST tự xác thực chữ ký và hạn token; RLS chỉ trả về dòng của chính người gọi.
    const res = await fetch(url + '/rest/v1/shop_members?select=user_id&limit=1', {
      headers,
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 401) return deny(401, 'unauthorized', 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.');
    if (!res.ok) return unavailable;
    const rows = await res.json();
    if (!Array.isArray(rows) || !rows.length) return deny(403, 'not_member', 'Tài khoản này chưa được cấp quyền cho quán.');
    return { ok: true };
  } catch (err) {
    return unavailable;
  }
}

module.exports = { requireShopMember };
