/* Lớp dữ liệu Supabase: đơn hàng (order_lines), thực đơn (shop_config), Realtime, ảnh món. */
(function (root) {
  'use strict';
  var PAGE = 1000, CHUNK = 500;

  function fromRow(r) {
    var l = {
      id: r.id, code: r.code, app: r.app, date: r.order_date, time: r.order_time, group: r.group_name,
      item: r.item, size: r.size, ice: r.ice, sweet: r.sweet, qty: r.qty, note: r.note,
      options: r.options || {}, status: r.status, statusLocked: r.status_locked, createdAt: Number(r.created_ms)
    };
    if (r.unit_price !== null && r.unit_price !== undefined) l.unitPrice = Number(r.unit_price);
    if (r.is_sample) l.sample = true;
    return l;
  }
  function chunks(list) {
    var out = [];
    for (var i = 0; i < list.length; i += CHUNK) out.push(list.slice(i, i + CHUNK));
    return out;
  }
  function must(res) { if (res.error) throw res.error; return res.data; }

  function create(client) {
    function rpc(name, args) { return client.rpc(name, args).then(must); }
    function loadLines(from, acc) {
      from = from || 0; acc = acc || [];
      return client.from('order_lines').select('*').order('id').range(from, from + PAGE - 1).then(must).then(function (rows) {
        acc = acc.concat(rows.map(fromRow));
        return rows.length < PAGE ? acc : loadLines(from + PAGE, acc);
      });
    }

    /* Các lần lưu/xóa trong cùng một thao tác được gộp thành một giao dịch. */
    var pending = null;
    function batch() {
      if (pending) return pending;
      var b = pending = { save: {}, remove: {}, mustExist: {}, requireFree: false };
      b.done = Promise.resolve().then(function () {
        pending = null;
        return commit({
          lines: Object.keys(b.save).map(function (k) { return b.save[k]; }),
          remove: Object.keys(b.remove), mustExist: Object.keys(b.mustExist), requireFree: b.requireFree
        });
      });
      return b;
    }
    function commit(op) {
      var lines = chunks(op.lines), removes = chunks(op.remove);
      var n = Math.max(lines.length, removes.length), run = Promise.resolve();
      var single = n <= 1;
      for (var i = 0; i < n; i++) {
        (function (part, del) {
          run = run.then(function () {
            return rpc('save_order_lines', {
              p_lines: part, p_delete: del,
              p_must_exist: single ? op.mustExist : [], p_require_free: single && op.requireFree
            });
          });
        })(lines[i] || [], removes[i] || []);
      }
      return run.catch(function (err) { err.op = op; throw err; });
    }

    return {
      loadLines: loadLines,
      commit: commit,
      /* before: dòng đang có (nếu là sửa) để phát hiện đơn đã bị máy khác xóa hoặc trùng mã mới */
      save: function (line, before) {
        var b = batch();
        b.save[line.id] = Object.assign({}, line);
        if (before) {
          b.mustExist[line.id] = 1;
          if (before.code !== line.code || before.date !== line.date) b.requireFree = true;
        }
        return b.done;
      },
      remove: function (id) {
        var b = batch();
        b.remove[id] = 1;
        return b.done;
      },
      createOrder: function (lines) { return rpc('create_order', { p_lines: lines }); },
      setStatus: function (ids, status) { return rpc('set_order_status', { p_ids: ids, p_status: status }); },
      importLines: function (lines) {
        return chunks(lines).reduce(function (run, part) {
          return run.then(function (total) {
            return rpc('import_order_lines', { p_lines: part }).then(function (n) { return total + n; });
          });
        }, Promise.resolve(0));
      },
      loadConfig: function () {
        return client.from('shop_config').select('data,revision').eq('id', 1).maybeSingle().then(must);
      },
      saveConfig: function (data, revision) { return rpc('save_shop_config', { p_data: data, p_revision: revision }); },
      uploadPhoto: function (dataUrl) {
        return fetch(dataUrl).then(function (r) { return r.blob(); }).then(function (blob) {
          var name = Date.now().toString(36) + Math.random().toString(36).slice(2, 8) + '.jpg';
          var bucket = client.storage.from('menu-photos');
          return bucket.upload(name, blob, { contentType: 'image/jpeg' }).then(must).then(function () {
            return bucket.getPublicUrl(name).data.publicUrl;
          });
        });
      },
      subscribe: function (on) {
        client.channel('nestchill')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'order_lines' }, function (p) {
            if (p.eventType === 'DELETE') on.remove(p.old.id); else on.upsert(fromRow(p.new));
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'shop_config' }, function () { on.config(); })
          /* Mỗi lần nối lại đều tải lại, vì sự kiện trong lúc mất mạng không được gửi bù */
          .subscribe(function (state) { if (state === 'SUBSCRIBED') on.resync(); });
      }
    };
  }

  var api = { create: create, fromRow: fromRow };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ncCloud = api;
})(this);
