/* ==========================================================================
   Chuyển động: chỉ gắn class và hiệu ứng, không đụng dữ liệu.
   - .m-enter: trang vừa mở, các khối lần lượt hiện ra (gỡ sau đó để việc vẽ lại không nhấp nháy)
   - .m-rows: danh sách vừa đổi (chuyển trang, lọc, chọn đơn)
   - .m-reveal: khối nằm dưới màn hình, hiện dần khi cuộn tới
   Tắt hoàn toàn khi máy bật "giảm chuyển động".
   ========================================================================== */
(function(){
  'use strict';
  if(window.matchMedia&&matchMedia('(prefers-reduced-motion:reduce)').matches)return;
  var root=document.documentElement,timers=new WeakMap();
  root.classList.add('motion');
  function pages(){return document.querySelectorAll('[id^="page-"]')}
  function current(){return Array.prototype.filter.call(pages(),function(p){return !p.hidden})[0]}

  function flash(el,cls,ms){
    if(!el)return;
    var t=timers.get(el)||{};clearTimeout(t[cls]);
    el.classList.remove(cls);void el.offsetWidth;el.classList.add(cls);
    t[cls]=setTimeout(function(){el.classList.remove(cls)},ms);timers.set(el,t);
  }

  /* Số trong thẻ thống kê chạy từ 0 lên; luôn trả lại đúng chuỗi gốc khi xong */
  function countUp(el){
    var node=el.firstChild;
    if(!node||node.nodeType!==3)return;
    var text=node.nodeValue,m=text.match(/^(\s*)(\d{1,3}(?:\.\d{3})+|\d+)(?![\d\/:,×x])(.*)$/);
    if(!m||/[×\/:]/.test(m[3]))return;
    var end=+m[2].replace(/\./g,''),start=null,last=text,dur=800;
    if(!end)return;
    function fmt(n){return m[2].indexOf('.')>-1?n.toLocaleString('vi-VN'):String(n)}
    function step(now){
      if(node.nodeValue!==last||!node.isConnected)return; /* trang đã vẽ lại: bỏ qua */
      if(start===null)start=now;
      var k=Math.min(1,(now-start)/dur),v=Math.round(end*(1-Math.pow(1-k,3)));
      last=node.nodeValue=k<1?m[1]+fmt(v)+m[3]:text;
      if(k<1)requestAnimationFrame(step);
    }
    last=node.nodeValue=m[1]+'0'+m[3];
    requestAnimationFrame(step);
  }

  /* Đường biểu đồ tự vẽ: cần độ dài chuẩn hoá = 1 */
  function prepareLines(page){
    Array.prototype.forEach.call(page.querySelectorAll('path.line,path.sp-line,path.a-line'),function(p){p.setAttribute('pathLength','1')});
  }

  var REVEAL='#temsec,#reportsec,#page-dashboard>.dash-grid,#page-dashboard>.card,.menu-admin-group,.options-editor,#pcPreview';
  var io='IntersectionObserver' in window?new IntersectionObserver(function(es){
    es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('m-shown');prepareLines(e.target);io.unobserve(e.target)}});
  },{rootMargin:'0px 0px -40px 0px'}):null;
  function reveal(page){
    if(!io)return;
    Array.prototype.forEach.call(page.querySelectorAll(REVEAL),function(el){
      el.classList.remove('m-reveal','m-shown');
      if(el.getBoundingClientRect().top>innerHeight-40){el.classList.add('m-reveal');io.observe(el)}
    });
  }

  function enter(page){
    if(!page)return;
    /* chờ trang vẽ xong rồi mới đo và chạy số */
    requestAnimationFrame(function(){
      prepareLines(page);reveal(page);flash(page,'m-enter',1700);
      Array.prototype.forEach.call(page.querySelectorAll('.kpi-val,.pc-stat b'),countUp);
    });
  }
  var mo=new MutationObserver(function(ms){ms.forEach(function(m){if(!m.target.hidden)enter(m.target)})});
  Array.prototype.forEach.call(pages(),function(p){mo.observe(p,{attributes:true,attributeFilter:['hidden']})});
  enter(current());

  /* Chạy lại hiệu ứng cho đúng phần vừa đổi */
  document.addEventListener('click',function(e){
    var t=e.target.closest&&e.target;if(!t)return;
    var page=current();if(!page)return;
    var target=null;
    if(t.closest('#pagination,#list thead th'))target=document.getElementById('list');
    else if(t.closest('#pcPages,.pc-list-controls'))target=page.querySelector('.pc-orders');
    else if(t.closest('#pcRows tr,#pcSelAll,#pcClear'))target=page;
    else if(t.closest('#menuGroupChips'))target=document.getElementById('menuAdminList');
    else if(t.closest('#exKinds'))target=page.querySelector('.ex-desk');
    else if(t.closest('#revRange'))target=document.getElementById('revChart');
    if(target)requestAnimationFrame(function(){
      if(target.classList.contains('m-reveal'))target.classList.add('m-shown');
      prepareLines(target);flash(target,'m-rows',900);
    });
  },true);
  document.addEventListener('orders-filter',function(){requestAnimationFrame(function(){flash(document.getElementById('list'),'m-rows',900)})});
  document.addEventListener('change',function(e){
    var id=e.target.id;
    if(id==='vDate')requestAnimationFrame(function(){flash(document.getElementById('list'),'m-rows',900)});
    if(id==='dashDate')enter(document.getElementById('page-dashboard'));
  });
})();
