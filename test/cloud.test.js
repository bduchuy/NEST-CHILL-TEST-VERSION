'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { create, fromRow } = require('../cloud.js');

function fake(error) {
  const calls = [];
  return { calls, rpc: async (name, args) => { calls.push([name, args]); return { data: null, error: error || null }; } };
}
const line = (id, code = 'A') => ({ id, code, date: '2026-12-23', item: 'x', qty: 1 });

test('các lần lưu và xóa trong một thao tác gộp thành một giao dịch', async () => {
  const client = fake(), cloud = create(client);
  await Promise.all([cloud.save(line('1'), line('1')), cloud.save(line('2')), cloud.remove('3')]);
  assert.equal(client.calls.length, 1);
  const args = client.calls[0][1];
  assert.deepEqual([args.p_lines.length, args.p_delete, args.p_must_exist, args.p_require_free], [2, ['3'], ['1'], false]);
});
test('đổi mã đơn thì yêu cầu mã mới chưa bị dùng', async () => {
  const client = fake();
  await create(client).save(line('1', 'B'), line('1', 'A'));
  assert.equal(client.calls[0][1].p_require_free, true);
});
test('lưu lỗi trả về thao tác để thử lại', async () => {
  await assert.rejects(create(fake({ message: 'offline' })).save(line('1')), (e) => e.op.lines.length === 1);
});
test('đổi dòng database về dạng web đang dùng', () => {
  const l = fromRow({ id: '1', order_date: '2026-12-23', order_time: '08:00', group_name: 'g', unit_price: null, status_locked: true, created_ms: '5' });
  assert.equal(l.date, '2026-12-23');
  assert.equal(l.createdAt, 5);
  assert.equal(l.statusLocked, true);
  assert.equal('unitPrice' in l, false);
});
