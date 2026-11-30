(function(){
'use strict';
var RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
var $ = function(id){return document.getElementById(id);};
function esc(s){return String(s).replace(/[&<>]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;'}[c];});}

/* ───────── 通用流水线引擎 ───────── */
function Pipe(el, cfg){
  this.el = el; this.cfg = cfg; this.tok = 0; this.map = {};
  var ol = document.createElement('ol'); ol.className = 'rail';
  var self = this;
  cfg.nodes.forEach(function(n){
    var li = document.createElement('li');
    li.className = 'node' + (n.gate ? ' gate' : '');
    li.innerHTML =
      '<span class="wire"><i></i></span>' +
      '<button type="button" class="n-head" aria-expanded="false">' +
        '<span class="mark"></span>' +
        '<span class="n-txt"><span class="n-name">' + n.name + '</span><span class="n-sub">' + n.sub + '</span></span>' +
        '<span class="chip"></span>' +
      '</button>' +
      '<div class="branch"></div>' +
      '<div class="n-body"><dl><dt>输入</dt><dd>' + n.i + '</dd><dt>输出</dt><dd>' + n.o + '</dd><dt>门禁</dt><dd class="g">' + n.g + '</dd></dl></div>';
    var btn = li.querySelector('.n-head');
    btn.addEventListener('click', function(){
      var open = li.classList.toggle('open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    ol.appendChild(li);
    self.map[n.id] = li;
  });
  el.appendChild(ol);
  var lg = document.createElement('div'); lg.className = 'legend';
  lg.innerHTML = '<span><i style="background:var(--flow)"></i>运行中</span><span><i style="background:var(--ink)"></i>完成</span><span><i class="d" style="background:var(--pass)"></i>门禁通过</span><span><i class="d" style="background:var(--block)"></i>拦截或等人</span><span><i style="background:var(--halt)"></i>熔断停链</span>';
  el.appendChild(lg);
}
Pipe.prototype.reset = function(){
  var m = this.map;
  Object.keys(m).forEach(function(k){
    var li = m[k];
    li.classList.remove('run','ok','pass','block','wait','halt','lit','send');
    li.removeAttribute('data-chip');
    li.querySelector('.chip').textContent = '';
    li.querySelector('.branch').textContent = '';
  });
  if (this.cfg.reset) this.cfg.reset();
};
Pipe.prototype.apply = function(st){
  if (st.n){
    var li = this.map[st.n];
    li.classList.remove('run','ok','pass','block','wait','halt');
    li.classList.add(st.s);
    var chip = li.querySelector('.chip');
    if (st.c){ chip.textContent = st.c; li.setAttribute('data-chip',''); }
    else if (st.s === 'run'){ chip.textContent = '运行中'; li.setAttribute('data-chip',''); }
    if (st.b) li.querySelector('.branch').textContent = st.b;
    if ((st.s === 'ok' || st.s === 'pass') && !st.stay){
      li.classList.add('lit');
      if (!RM){ li.classList.remove('send'); void li.offsetWidth; li.classList.add('send'); }
    }
  }
  if (st.f) st.f();
};
Pipe.prototype.play = function(name){
  var self = this, tk = ++this.tok, steps = this.cfg.scen[name], i = 0;
  this.reset();
  return new Promise(function(done){
    (function next(){
      if (tk !== self.tok) return done(false);
      if (i >= steps.length) return done(true);
      var st = steps[i++];
      self.apply(st);
      var d = st.t == null ? 700 : st.t;
      setTimeout(next, RM ? Math.min(d, 60) : d);
    })();
  });
};

function wire(pipe, ctrlSel){
  var ctrl = document.querySelector(ctrlSel);
  var btns = ctrl.querySelectorAll('button');
  var st = ctrl.querySelector('.st');
  function run(name){
    btns.forEach(function(b){ b.setAttribute('aria-pressed', b.getAttribute('data-play') === name ? 'true' : 'false'); });
    st.textContent = '播放中';
    return pipe.play(name).then(function(fin){ if (fin) st.textContent = '播完，可以点节点看细节'; return fin; });
  }
  btns.forEach(function(b){ b.addEventListener('click', function(){ pipe.auto = true; pipe.user = true; run(b.getAttribute('data-play')); }); });
  // 进入视口自动播一次：先正常，再演示故障
  if ('IntersectionObserver' in window){
    var io = new IntersectionObserver(function(es){
      es.forEach(function(e){
        if (e.isIntersecting && !pipe.auto){
          pipe.auto = true; io.disconnect();
          run('ok').then(function(fin){ if (fin) setTimeout(function(){ if (!pipe.user) run('fault'); }, 1600); });
        }
      });
    }, {threshold: .18});
    io.observe(pipe.el.closest('.demo'));
  } else { run('ok'); }
}


/* ───────── 首屏信号图：三条流水线，第一条每三轮熔断一次 ───────── */
(function(){
  var fig = $('sig'); if (!fig) return;
  var NS = 'http://www.w3.org/2000/svg', g = $('spk'), hp = $('slh'), HL = hp.getTotalLength();
  function pk(){ var w = document.createElementNS(NS, 'g'); w.innerHTML = '<circle class="pk-g" r="12"/><circle class="pk" r="5"/>'; g.appendChild(w); return w; }
  var lanes = [1, 2, 3].map(function(i, k){
    var p = $('sl' + i), L = p.getTotalLength(), lo = 0, hi = L;
    while (hi - lo > 1){ var m = (lo + hi) / 2; if (p.getPointAtLength(m).x < 448) lo = m; else hi = m; }
    return {p:p, L:L, gate:hi, gEl:$('sg' + i), d:-k * 170, run:0, mode:'main', fl:false, hold:0, el:pk()};
  });
  var V = 150, last = 0, raf = 0, on = false;
  function put(l, pt){ l.el.setAttribute('transform', 'translate(' + pt.x + ',' + pt.y + ')'); }
  function flash(el, c, ms){ el.classList.add(c); setTimeout(function(){ el.classList.remove(c); }, ms); }
  function frame(ts){
    var dt = last ? Math.min((ts - last) / 1000, .05) : 0; last = ts;
    lanes.forEach(function(l, k){
      if (l.hold > 0){ l.hold -= dt; if (l.hold <= 0){ fig.classList.remove('halted'); l.mode = 'main'; l.d = 0; l.fl = false; l.run++; l.el.classList.remove('h'); } l.el.style.opacity = 0; return; }
      l.d += V * dt;
      if (l.d < 0){ l.el.style.opacity = 0; return; }
      l.el.style.opacity = 1;
      if (l.mode === 'main'){
        if (!l.fl && l.d >= l.gate){
          l.fl = true;
          if (k === 0 && l.run % 3 === 2){ l.mode = 'halt'; l.d = 0; l.el.classList.add('h'); flash(l.gEl, 'h', 1800); fig.classList.add('halted'); }
          else flash(l.gEl, 'p', 520);
        }
        if (l.mode === 'main'){
          if (l.d >= l.L){ l.d = -60 - Math.random() * 120; l.fl = false; l.run++; l.el.style.opacity = 0; return; }
          put(l, l.p.getPointAtLength(l.d));
        }
      }
      if (l.mode === 'halt'){
        if (l.d >= HL){ l.hold = 1.4; return; }
        put(l, hp.getPointAtLength(l.d));
      }
    });
    if (on) raf = requestAnimationFrame(frame);
  }
  function start(){ if (on || RM) return; on = true; last = 0; raf = requestAnimationFrame(frame); }
  function stop(){ on = false; cancelAnimationFrame(raf); }
  if (RM){ lanes.forEach(function(l){ l.el.style.opacity = 0; l.gEl.classList.add('p'); }); return; }
  if ('IntersectionObserver' in window){
    new IntersectionObserver(function(es){ es.forEach(function(e){ e.isIntersecting ? start() : stop(); }); }).observe(fig);
  } else start();
  document.addEventListener('visibilitychange', function(){ document.hidden ? stop() : start(); });
})();

/* ───────── 项目色带底部的图案：各用自己系统里的东西 ───────── */
(function(){
  var seed = 7; function rnd(){ seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
  document.querySelectorAll('.motif').forEach(function(m){
    var kind = m.getAttribute('data-m'), n = kind === 'strip' ? 72 : 120, h = '';
    for (var k = 0; k < n; k++){
      if (kind === 'ticks'){
        // 一章一格：写完的章，偶尔有被验收打回的.failed章
        var cls = k < 92 ? 'd' : '', fail = (k === 36 || k === 71);
        h += '<i class="' + (fail ? 'f' : cls) + '" style="height:' + (fail ? 100 : 55 + rnd() * 35) + '%"></i>';
      } else if (kind === 'strip'){
        // 大脑工作台的一天：每10分钟一格
        var r = rnd(), c = '#C3CCD5', hh = 46;
        if (k === 8 || k === 66){ c = '#BE3A2B'; hh = 100; }
        else if (k === 15 || k === 19 || k === 22 || k === 41){ c = '#0B7A5F'; hh = 100; }
        else if (k === 4 || k === 32 || k === 55){ c = '#A86A12'; hh = 70; }
        else if (r < .06){ c = 'rgba(227,231,235,.35)'; hh = 40; }
        h += '<i style="background:' + c + ';height:' + hh + '%"></i>';
      } else if (kind === 'wave'){
        // 采访音频的波形
        var x = k / n, env = .35 + .65 * Math.abs(Math.sin(x * 9.3) * Math.sin(x * 3.1 + 1));
        h += '<i style="height:' + Math.max(8, env * (40 + rnd() * 60)) + '%"></i>';
      } else if (kind === 'lines'){
        // 原文的行：被引用的那几行高亮
        var hit = (k > 30 && k < 38) || (k > 74 && k < 80);
        h += '<i class="' + (hit ? 'd' : '') + '" style="height:' + (hit ? 100 : 28 + rnd() * 40) + '%"></i>';
      } else {
        // Agent循环：每次工具调用一格
        var on = (k % 9 === 0) || (k % 9 === 3 && rnd() > .3);
        h += '<i class="' + (on ? 'd' : '') + '" style="height:' + (on ? 100 : 30) + '%"></i>';
      }
    }
    m.innerHTML = h;
  });
})();

window.PF = {$:$, esc:esc, RM:RM, Pipe:Pipe, wire:wire};
})();
