/* Sidebar máy tính: thu gọn/mở rộng và "tab" đi theo mục đang chọn. */
(function () {
  var nav = document.querySelector('.navdropdown'), panel = document.getElementById('navDropdown');
  if (!nav || !panel) return;
  var root = document.documentElement, KEY = 'nestchill.sidebar';

  var head = document.createElement('div');
  head.className = 'side-head';
  head.innerHTML = '<span class="side-logo"><img src="assets/login-mark.png" alt=""></span>' +
    '<span class="side-title"><b>Nest Chill</b><small>Yến Sào Nha Trang</small></span>' +
    '<button type="button" class="side-toggle" aria-controls="navDropdown">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg></button>';
  nav.insertBefore(head, panel);
  var toggle = head.querySelector('.side-toggle');

  var stars = document.createElement('span');
  stars.className = 'side-stars';
  stars.setAttribute('aria-hidden', 'true');
  [[18, 58], [72, 64], [42, 71], [85, 77], [12, 83], [58, 89], [30, 94]].forEach(function (p, i) {
    var s = document.createElement('i');
    s.style.cssText = 'left:' + p[0] + '%;top:' + p[1] + '%;animation-delay:' + (i * 0.45) + 's';
    stars.appendChild(s);
  });
  nav.appendChild(stars);

  var ind = document.createElement('span');
  ind.className = 'side-ind';
  ind.setAttribute('aria-hidden', 'true');
  panel.insertBefore(ind, panel.firstChild);

  /* Bản chữ đậm nằm trong khung kem: khung đi tới đâu, chữ đậm lộ ra tới đó */
  var lens = document.createElement('span'), ghost = document.createElement('span');
  lens.className = 'side-lens';
  ghost.className = 'side-ghost';
  lens.appendChild(ghost);
  ind.appendChild(lens);

  function offset(el) {
    /* offsetTop/Left không tính transform nên không bị lệch khi mục đang chạy hiệu ứng */
    var x = 0, y = 0;
    while (el && el !== panel) { x += el.offsetLeft; y += el.offsetTop; el = el.offsetParent; }
    return { x: x, y: y };
  }

  function paint() {
    var pad = parseFloat(getComputedStyle(panel).paddingLeft) || 0;
    var copy = document.createDocumentFragment();
    Array.prototype.forEach.call(panel.querySelectorAll('button'), function (b) {
      if (!b.offsetHeight) return;
      var item = document.createElement('span'), at = offset(b), name = b.querySelector('b');
      item.className = 'side-copy';
      item.style.cssText = 'top:' + at.y + 'px;left:' + (at.x - pad) + 'px;height:' + b.offsetHeight + 'px';
      if (b.getAttribute('aria-expanded') === 'true') item.setAttribute('data-open', '');
      if (name) item.style.font = getComputedStyle(name).font;
      /* chỉ chép icon, tên và mũi tên; bỏ qua vệt sóng khi bấm */
      Array.prototype.forEach.call(b.children, function (c) {
        if (c.matches('.ico,.nav-caret') || c.querySelector('b')) item.appendChild(c.cloneNode(true));
      });
      copy.appendChild(item);
    });
    ghost.textContent = '';
    ghost.appendChild(copy);
  }

  /* Tên mục hiện khi rê chuột lúc thanh đang thu gọn */
  function titles(mini) {
    Array.prototype.forEach.call(panel.querySelectorAll('button'), function (b) {
      var name = b.querySelector('b');
      if (mini && name) b.title = name.textContent; else b.removeAttribute('title');
    });
  }

  /* Đặt tab vào mục đang chọn; mục nằm trong Cài đặt đang đóng thì đặt vào nút Cài đặt */
  function place() {
    var on = panel.querySelector('button[aria-current="page"]');
    var sub = document.getElementById('navSettingsSub');
    if (on && sub && sub.hidden && sub.contains(on)) on = document.getElementById('navSettings');
    Array.prototype.forEach.call(panel.querySelectorAll('.side-on'), function (b) { if (b !== on) b.classList.remove('side-on'); });
    if (on && on.getAttribute('aria-current') !== 'page') on.classList.add('side-on');
    if (!on || !on.offsetHeight) { ind.style.opacity = '0'; return; }
    var top = offset(on).y;
    paint();
    ind.style.height = on.offsetHeight + 'px';
    /* hai lớp đi ngược nhau cùng nhịp, nên chữ đậm luôn đứng yên đúng chỗ */
    ind.style.transform = 'translate3d(0,' + top + 'px,0)';
    ghost.style.transform = 'translate3d(0,' + -top + 'px,0)';
    ind.style.opacity = '1';
  }

  function setMini(mini, save) {
    root.classList.toggle('side-mini', mini);
    toggle.setAttribute('aria-expanded', String(!mini));
    toggle.setAttribute('aria-label', mini ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên');
    titles(mini);
    place();
    if (save) { try { localStorage.setItem(KEY, mini ? 'mini' : 'full'); } catch (e) {} }
  }

  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) {}
  var narrow = window.matchMedia('(max-width:1120px)');
  setMini(saved ? saved === 'mini' : narrow.matches);
  var follow = function (e) { if (!saved) setMini(e.matches); };
  if (narrow.addEventListener) narrow.addEventListener('change', follow);

  toggle.addEventListener('click', function () {
    var mini = !root.classList.contains('side-mini');
    saved = mini ? 'mini' : 'full';
    setMini(mini, true);
    /* biểu đồ và bố cục tính lại sau khi bề rộng đổi xong */
    setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 420);
  });

  new MutationObserver(place).observe(panel, { subtree: true, attributes: true, attributeFilter: ['aria-current', 'hidden'] });
  window.addEventListener('resize', place);
  if (window.ResizeObserver) new ResizeObserver(place).observe(panel);
  requestAnimationFrame(function () { requestAnimationFrame(function () { place(); root.classList.add('side-anim'); }); });
})();
