/* Đăng nhập tài khoản quán (Supabase Auth). Chưa đăng nhập thì toàn bộ app bị che và khóa. */
(function () {
  'use strict';
  var URL_ = 'https://vycnelvtynposseqshof.supabase.co';
  var KEY = 'sb_publishable_1oJfL5sWBC84elyPwsRVPA_Y1IHqT_m';
  var OK_KEY = 'nestchill.member';
  var $ = function (id) { return document.getElementById(id); };
  var gate = $('authGate'), form = $('authForm'), msg = $('authMsg'), btn = $('authSubmit');
  var client = window.supabase && window.supabase.createClient(URL_, KEY);

  function store(value) {
    try { if (value) localStorage.setItem(OK_KEY, value); else localStorage.removeItem(OK_KEY); } catch (e) {}
  }
  function stored() { try { return localStorage.getItem(OK_KEY); } catch (e) { return null; } }

  var admitted;
  var ready = new Promise(function (resolve) { admitted = resolve; });
  var eye = $('authEye');
  function showPassword(show) {
    $('authPassword').type = show ? 'text' : 'password';
    eye.setAttribute('aria-pressed', String(show));
    eye.setAttribute('aria-label', show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
  }
  eye.addEventListener('click', function () { showPassword($('authPassword').type === 'password'); });

  function lock(locked, text) {
    if (!locked) admitted(client);
    gate.hidden = !locked;
    Array.prototype.forEach.call(document.body.children, function (el) {
      if (el !== gate && el.tagName !== 'SCRIPT') el.inert = locked;
    });
    document.documentElement.classList.toggle('auth-locked', locked);
    msg.textContent = text || '';
    form.hidden = false;
  }

  /* Chỉ mở app cho thành viên quán. Mất mạng thì vẫn cho máy đã từng xác nhận dùng tiếp. */
  function admit(session) {
    var id = session.user.id;
    return client.from('shop_members').select('user_id').limit(1).then(function (res) {
      if (res.error) {
        if (stored() === id) { lock(false); return; }
        lock(true, 'Không kiểm tra được quyền truy cập. Hãy kiểm tra mạng rồi thử lại.');
        return;
      }
      if (!res.data.length) {
        store('');
        return client.auth.signOut({ scope: 'local' }).then(function () {
          lock(true, 'Tài khoản này chưa được cấp quyền cho quán.');
        });
      }
      store(id);
      lock(false);
    });
  }

  window.ncAuth = {
    ready: ready,
    token: function () {
      if (!client) return Promise.resolve('');
      return client.auth.getSession().then(function (res) {
        return res.data.session ? res.data.session.access_token : '';
      });
    }
  };

  if (!client) { lock(true, 'Không tải được thư viện đăng nhập. Hãy kiểm tra mạng và tải lại trang.'); return; }

  lock(true);
  form.hidden = true;
  client.auth.getSession().then(function (res) {
    if (res.data.session) return admit(res.data.session);
    lock(true);
  }).catch(function () { lock(true, 'Không kiểm tra được đăng nhập. Hãy tải lại trang.'); });

  client.auth.onAuthStateChange(function (event) {
    if (event === 'SIGNED_OUT' && gate.hidden) { store(''); lock(true); }
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    btn.disabled = true;
    msg.textContent = 'Đang đăng nhập…';
    client.auth.signInWithPassword({ email: $('authEmail').value.trim(), password: $('authPassword').value })
      .then(function (res) {
        if (res.error) {
          msg.textContent = res.error.code === 'invalid_credentials' ? 'Sai email hoặc mật khẩu.' : 'Chưa đăng nhập được. Vui lòng thử lại.';
          return;
        }
        $('authPassword').value = '';
        showPassword(false);
        return admit(res.data.session);
      })
      .catch(function () { msg.textContent = 'Không kết nối được máy chủ. Vui lòng thử lại.'; })
      .then(function () { btn.disabled = false; });
  });

  var out = $('navLogout');
  if (out) out.addEventListener('click', function () {
    store('');
    client.auth.signOut({ scope: 'local' }).then(function () { lock(true); });
  });
})();
