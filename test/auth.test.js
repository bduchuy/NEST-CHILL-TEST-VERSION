'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { requireShopMember } = require('../api/_lib/auth');

async function withFetch(reply, run) {
  const original = global.fetch;
  global.fetch = async () => {
    if (reply instanceof Error) throw reply;
    return { status: reply.status, ok: reply.status < 300, json: async () => reply.body };
  };
  try { return await run(); }
  finally { global.fetch = original; }
}
const bearer = { authorization: 'Bearer a.b.c' };
const check = (headers, reply) => withFetch(reply, () => requireShopMember({ headers }));

test('thiếu token bị từ chối', async () => {
  assert.equal((await check({}, { status: 200, body: [] })).status, 401);
});
test('token hết hạn, người ngoài quán, lỗi mạng đều bị từ chối', async () => {
  assert.equal((await check(bearer, { status: 401, body: {} })).status, 401);
  assert.equal((await check(bearer, { status: 200, body: [] })).status, 403);
  assert.equal((await check(bearer, new Error('offline'))).status, 503);
});
test('thành viên quán được phép', async () => {
  assert.equal((await check(bearer, { status: 200, body: [{ user_id: 'x' }] })).ok, true);
});
for (const name of ['parse-order', 'parse-menu']) {
  test(name + ' trả 401 khi chưa đăng nhập', async () => {
    const handler = require('../api/' + name);
    const res = {
      setHeader() {},
      status(code) { this.code = code; return this; },
      json() { return this; },
      end() { return this; },
    };
    await handler({ method: 'POST', headers: {}, body: {} }, res);
    assert.equal(res.code, 401);
  });
}
