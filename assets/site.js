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


/* ───────── 首屏流水线图：所有项目共用的一种跑法。通过、转人工、熔断按固定节奏轮流出现 ───────── */
(function(){
  var fig = $('flow'); if (!fig) return;
  var NS = 'http://www.w3.org/2000/svg', tkG = $('flTk');
  var M = $('flM'), H = $('flH'), X = $('flX'), LH = H.getTotalLength(), LX = X.getTotalLength();
  var key = $('flKey').children, st = $('flSt'), msg = $('flMsg'), n = [$('flN1'), $('flN2'), $('flN3')], cnt = [0, 0, 0];
  var SEQ = ['pass', 'pass', 'human', 'pass', 'pass', 'pass', 'human', 'pass', 'halt'], si = 0;
  var TXT = {
    pass:'门禁通过，结果交付',
    human:'置信度不够，转人工确认',
    back:'人工确认完，继续往下走',
    halt:'连续失败，熔断停链，等人排查',
    resume:'排查完，从断点续跑'
  };
  function hl(k){ for (var i = 0; i < key.length; i++) key[i].classList.toggle('on', i === k); }
  function say(t, k){ msg.textContent = t; if (k != null) hl(k); }
  function flash(el, ms){ el.classList.add('on'); setTimeout(function(){ el.classList.remove('on'); }, ms); }
  function bump(i){ cnt[i]++; n[i].textContent = cnt[i]; }
  // 主线上 x 坐标就是长度：起点20
  function onMain(x){ return M.getPointAtLength(x - 20); }
  var toks = [], V = 160, spawnT = 0, halted = 0, last = 0, raf = 0, on = false;
  function mk(){
    var g = document.createElementNS(NS, 'g');
    g.innerHTML = '<circle class="tk-g" r="9"/><circle class="tk" r="3.6"/>';
    tkG.appendChild(g);
    toks.push({el:g, seg:'A', x:70, d:0, wait:0, ai:false});
  }
  function put(t, pt){ t.el.setAttribute('transform', 'translate(' + pt.x.toFixed(1) + ',' + pt.y.toFixed(1) + ')'); }
  function kill(t){ t.el.remove(); t.dead = true; }
  function frame(ts){
    var dt = last ? Math.min((ts - last) / 1000, .05) : 0; last = ts;
    if (halted > 0){
      halted -= dt;
      if (halted <= 0){ fig.classList.remove('halt'); st.textContent = 'RUNNING'; say(TXT.resume, 4); spawnT = .6; }
    } else {
      spawnT -= dt;
      if (spawnT <= 0){ mk(); spawnT = 1.25; flash($('flIn'), 260); }
      toks.forEach(function(t){
        if (t.wait > 0){ t.wait -= dt; if (t.wait <= 0){ $('flHu').classList.remove('on'); say(TXT.back, 3); } return; }
        if (t.seg === 'A'){
          t.x += V * dt;
          if (!t.ai && t.x >= 250){ t.ai = true; fig.classList.add('work'); setTimeout(function(){ fig.classList.remove('work'); }, 260); }
          if (t.x >= 420){
            flash($('flG'), 320);
            var o = SEQ[si++ % SEQ.length];
            if (o === 'pass'){ t.seg = 'B'; t.x = 420; say(TXT.pass, 2); }
            else if (o === 'human'){ t.seg = 'H'; t.d = 0; t.held = false; bump(1); say(TXT.human, 3); }
            else { t.seg = 'X'; t.d = 0; say(TXT.halt, 4); }
          }
          if (t.seg === 'A' || t.seg === 'B') put(t, onMain(t.x));
        } else if (t.seg === 'B'){
          t.x += V * dt;
          if (t.x >= 610){ flash($('flC'), 360); bump(0); kill(t); return; }
          put(t, onMain(t.x));
        } else if (t.seg === 'H'){
          t.d += V * dt;
          if (!t.held && t.d >= LH / 2){ t.held = true; t.d = LH / 2; t.wait = 1.1; $('flHu').classList.add('on'); }
          if (t.d >= LH){ flash($('flC'), 360); bump(0); kill(t); return; }
          put(t, H.getPointAtLength(t.d));
        } else if (t.seg === 'X'){
          t.d += V * dt;
          if (t.d >= LX){
            bump(2); kill(t);
            // 停链：在途的全部清掉，整条线停住
            toks.forEach(function(o){ if (!o.dead) kill(o); });
            fig.classList.add('halt'); st.textContent = 'HALTED'; halted = 2.6; $('flHu').classList.remove('on');
            return;
          }
          put(t, X.getPointAtLength(t.d));
        }
      });
      toks = toks.filter(function(t){ return !t.dead; });
    }
    if (on) raf = requestAnimationFrame(frame);
  }
  function start(){ if (on || RM) return; on = true; last = 0; raf = requestAnimationFrame(frame); }
  function stop(){ on = false; cancelAnimationFrame(raf); }
  if (RM) return;
  if ('IntersectionObserver' in window){
    new IntersectionObserver(function(es){ es.forEach(function(e){ e.isIntersecting && !document.hidden ? start() : stop(); }); }).observe(fig);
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
