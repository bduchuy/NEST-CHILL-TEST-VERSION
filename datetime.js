/* ==========================================================================
   Ô ngày / giờ dùng chung: thay mọi input date, time của trình duyệt bằng lịch và bảng giờ của app.
   Input gốc vẫn giữ giá trị (ẩn đi), nên code đọc/ghi .value và nghe input, change như cũ.
   Ô mới thêm vào trang cũng được tự nâng cấp.
   ========================================================================== */
(function(){
  'use strict';
  var CAL='<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 9h18"/></svg>';
  var CLOCK='<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  var CHEV='<svg class="dt-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>';
  var open=null,seq=0;
  function p2(n){return (n<10?'0':'')+n}
  function iso(d){return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())}

  var valueProp=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
  Object.defineProperty(HTMLInputElement.prototype,'value',{configurable:true,enumerable:valueProp.enumerable,get:valueProp.get,
    set:function(v){valueProp.set.call(this,v);if(this._dtSync)this._dtSync()}});

  function commit(input,v){
    if(input.value===v)return;
    input.value=v;
    input.dispatchEvent(new Event('input',{bubbles:true}));
    input.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function close(focus){
    if(!open)return;
    var o=open;open=null;
    o.layer.remove();o.btn.setAttribute('aria-expanded','false');
    if(focus)o.btn.focus();
  }
  /* Đặt bảng chọn ngay dưới ô (hoặc phía trên nếu thiếu chỗ), luôn nằm trong màn hình */
  function place(){
    if(!open)return;
    var pop=open.pop,r=open.btn.getBoundingClientRect();
    if(!r.width){close();return}
    var w=pop.offsetWidth,h=pop.offsetHeight;
    var x=Math.max(8,Math.min(r.left,innerWidth-w-8)),y=r.bottom+6;
    if(y+h>innerHeight-8)y=r.top-h-6>=8?r.top-h-6:Math.max(8,innerHeight-h-8);
    pop.style.left=x+'px';pop.style.top=y+'px';
    /* bù lại nếu hộp chứa có transform làm lệch toạ độ fixed */
    var at=pop.getBoundingClientRect();
    pop.style.left=(2*x-at.left)+'px';pop.style.top=(2*y-at.top)+'px';
  }

  function drawDate(){
    var input=open.input,pop=open.pop,y=open.ym[0],m=open.ym[1],lead=(new Date(y,m,1).getDay()+6)%7,today=iso(new Date()),cur=input.value,cells='';
    var has=window.orderDates?window.orderDates():{};
    for(var i=0;i<42;i++){
      var d=new Date(y,m,1-lead+i),v=iso(d),off=(input.min&&v<input.min)||(input.max&&v>input.max);
      cells+='<button type="button" class="dp-day'+(d.getMonth()!==m?' is-out':'')+(v===today?' is-today':'')+(v===cur?' is-selected':'')+(has[v]?' has-orders':'')+'" data-day="'+v+'"'+(off?' disabled':'')+'>'+d.getDate()+'</button>';
    }
    function nav(dir,label,path){return '<button type="button" class="dp-nav" data-move="'+dir+'" aria-label="'+label+'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg></button>'}
    pop.innerHTML='<div class="dp-head">'+nav(-1,'Tháng trước','m15 18-6-6 6-6')+'<b>Tháng '+(m+1)+', '+y+'</b>'+nav(1,'Tháng sau','m9 18 6-6-6-6')+'</div>'+
      '<div class="dp-grid dp-week">'+['T2','T3','T4','T5','T6','T7','CN'].map(function(t){return '<span>'+t+'</span>'}).join('')+'</div><div class="dp-grid">'+cells+'</div>'+
      '<div class="dp-foot"><button type="button" data-clear>Xóa</button><button type="button" data-day="'+today+'">Hôm nay</button></div>';
  }
  function drawTime(){
    var v=open.input.value.split(':');
    function column(label,count,selected,attr){
      var h='';for(var i=0;i<count;i++){var n=p2(i);h+='<button type="button" class="tp-item'+(n===selected?' is-selected':'')+'" data-'+attr+'="'+n+'">'+n+'</button>'}
      return '<div><span>'+label+'</span><div class="tp-list">'+h+'</div></div>';
    }
    open.pop.innerHTML='<div class="dp-head"><b>Chọn giờ</b></div><div class="tp-cols">'+column('Giờ',24,v[0],'h')+column('Phút',60,v[1],'m')+'</div>'+
      '<div class="dp-foot"><button type="button" data-clear>Xóa</button><button type="button" data-now>Bây giờ</button><button type="button" data-done>Xong</button></div>';
  }
  /* chỉ cuộn trong cột, không cuộn cả trang */
  function center(){
    Array.prototype.forEach.call(open.pop.querySelectorAll('.tp-list'),function(l){var s=l.querySelector('.is-selected');if(s)l.scrollTop=s.offsetTop-(l.clientHeight-s.offsetHeight)/2});
  }
  function onPick(e){
    /* giữ cho bảng lọc nâng cao, form... không coi đây là bấm ra ngoài */
    e.stopPropagation();e.preventDefault();
    var b=e.target.closest('button');if(!b||!open)return;
    var input=open.input,d=b.dataset;
    if(d.move){var n=new Date(open.ym[0],open.ym[1]+ +d.move,1);open.ym=[n.getFullYear(),n.getMonth()];drawDate();place();return}
    if(d.day){commit(input,d.day);close(true);return}
    if(b.hasAttribute('data-clear')){commit(input,'');close(true);return}
    if(b.hasAttribute('data-done')){close(true);return}
    if(b.hasAttribute('data-now')){var now=new Date();commit(input,p2(now.getHours())+':'+p2(now.getMinutes()));close(true);return}
    var v=(input.value||'00:00').split(':');
    if(d.h)v[0]=d.h;else if(d.m)v[1]=d.m;
    commit(input,v[0]+':'+v[1]);
    Array.prototype.forEach.call(open.pop.querySelectorAll('.tp-item'),function(x){x.classList.toggle('is-selected',x.dataset.h===v[0]||x.dataset.m===v[1])});
  }
  function show(input,btn){
    var same=open&&open.input===input;close();if(same)return;
    var layer=document.createElement('div'),pop=document.createElement('div'),time=input.type==='time';
    layer.className='dt-layer';
    pop.className='date-pop'+(time?' time-pop':'');pop.setAttribute('role','dialog');pop.setAttribute('aria-label',time?'Chọn giờ':'Chọn ngày');
    layer.appendChild(pop);
    /* trong hộp thoại modal thì bảng chọn phải nằm trong hộp thoại mới bấm được */
    (btn.closest('dialog')||document.body).appendChild(layer);
    pop.addEventListener('click',onPick);
    var d=input.value?new Date(input.value+'T00:00'):new Date();
    open={input:input,btn:btn,layer:layer,pop:pop,ym:time?null:[d.getFullYear(),d.getMonth()]};
    btn.setAttribute('aria-expanded','true');
    if(time)drawTime();else drawDate();
    place();if(time)center();
  }

  function enhance(input){
    if(input._dtSync||input.hidden||(input.type!=='date'&&input.type!=='time'))return;
    var time=input.type==='time',btn=document.createElement('button');
    btn.type='button';btn.className='dt-trigger';btn.id=(input.id||'dt'+(++seq))+'Btn';
    btn.setAttribute('aria-haspopup','dialog');btn.setAttribute('aria-expanded','false');
    btn.innerHTML=(time?CLOCK:CAL)+'<span class="dt-value"></span>'+CHEV;
    var label=input.id&&document.querySelector('label[for="'+input.id+'"]');
    if(label)label.htmlFor=btn.id;
    input.parentNode.insertBefore(btn,input);
    input.hidden=true;
    input._dtSync=function(){
      var v=input.value,s=btn.querySelector('.dt-value'),d=v.split('-');
      s.textContent=!v?(time?'--:--':'dd/mm/yyyy'):time?v:d[2]+'/'+d[1]+'/'+d[0];
      btn.classList.toggle('is-empty',!v);btn.disabled=input.disabled;
    };
    new MutationObserver(input._dtSync).observe(input,{attributes:true,attributeFilter:['value','disabled']});
    input.addEventListener('change',input._dtSync);
    btn.addEventListener('click',function(){show(input,btn)});
    input._dtSync();
  }
  function scan(root){
    if(root.tagName==='INPUT')enhance(root);
    else if(root.querySelectorAll)Array.prototype.forEach.call(root.querySelectorAll('input[type=date],input[type=time]'),enhance);
  }
  scan(document);
  new MutationObserver(function(ms){
    ms.forEach(function(m){Array.prototype.forEach.call(m.addedNodes,function(n){if(n.nodeType===1)scan(n)})});
    if(open&&!open.btn.isConnected)close();
  }).observe(document.body,{childList:true,subtree:true});
  document.addEventListener('pointerdown',function(e){if(open&&!open.pop.contains(e.target)&&!open.btn.contains(e.target))close()},true);
  /* bắt trước để Escape chỉ đóng bảng chọn, không đóng luôn hộp thoại hay form phía sau */
  window.addEventListener('keydown',function(e){if(open&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close(true)}},true);
  window.addEventListener('scroll',function(e){if(open&&!open.pop.contains(e.target))place()},true);
  window.addEventListener('resize',function(){close()});
  document.addEventListener('close',function(){close()},true);
})();
