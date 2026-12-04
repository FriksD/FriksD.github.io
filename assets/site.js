(function(){
'use strict';
var RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
var $ = function(id){return document.getElementById(id);};
function esc(s){return String(s).replace(/[&<>]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;'}[c];});}
var each = function(list, fn){ Array.prototype.forEach.call(list, fn); };

/* ───────── 通用流水线引擎（项目页的演示用） ───────── */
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
    each(btns, function(b){ b.setAttribute('aria-pressed', b.getAttribute('data-play') === name ? 'true' : 'false'); });
    st.textContent = '播放中';
    return pipe.play(name).then(function(fin){ if (fin) st.textContent = '播完，可以点节点看细节'; return fin; });
  }
  each(btns, function(b){ b.addEventListener('click', function(){ pipe.auto = true; pipe.user = true; run(b.getAttribute('data-play')); }); });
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

/* ───────── 顶栏滚动后出现分隔线 ───────── */
(function(){
  var nav = document.querySelector('.nav'); if (!nav) return;
  function on(){ nav.classList.toggle('scrolled', (window.scrollY || window.pageYOffset) > 4); }
  window.addEventListener('scroll', on, {passive:true}); on();
})();

/* ───────── 复制邮箱 ───────── */
each(document.querySelectorAll('[data-copy]'), function(b){
  var label = b.textContent, tm = 0;
  b.addEventListener('click', function(){
    var v = b.getAttribute('data-copy');
    function ok(){
      b.textContent = '已复制'; b.classList.add('done');
      clearTimeout(tm); tm = setTimeout(function(){ b.textContent = label; b.classList.remove('done'); }, 1800);
    }
    function legacy(){
      var t = document.createElement('textarea');
      t.value = v; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(t); t.select();
      try { if (document.execCommand('copy')) ok(); } catch (e) {}
      document.body.removeChild(t);
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(v).then(ok, legacy);
    else legacy();
  });
});

/* ───────── 首页：两张卡里的面板。选项卡自动轮播，用户一点就停在他选的那个 ───────── */
function Cycler(root, tabs, show, hold){
  var i = 0, auto = !RM, el = 0, dur = 0, vis = false, started = false, raf = 0, last = 0;
  function clearP(){ each(tabs, function(t){ t.style.removeProperty('--p'); }); }
  function sel(k, user){
    if (user && auto){ auto = false; cancelAnimationFrame(raf); raf = 0; }
    i = k; started = true;
    each(tabs, function(t, j){ var on = j === k; t.setAttribute('aria-selected', on ? 'true' : 'false'); t.tabIndex = on ? 0 : -1; });
    clearP();
    dur = show(k) + hold; el = 0;
  }
  function loop(ts){
    raf = 0;
    if (!auto || !vis || document.hidden){ last = 0; return; }
    if (last) el += ts - last;
    last = ts;
    tabs[i].style.setProperty('--p', Math.min(el / dur, 1).toFixed(3));
    if (el >= dur) sel((i + 1) % tabs.length);
    raf = requestAnimationFrame(loop);
  }
  function kick(){ if (auto && vis && !raf && !document.hidden){ last = 0; raf = requestAnimationFrame(loop); } }
  each(tabs, function(t, j){
    t.addEventListener('click', function(){ sel(j, true); });
    t.addEventListener('keydown', function(e){
      var n = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? j + 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? j - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;
      if (n == null) return;
      e.preventDefault(); n = (n + tabs.length) % tabs.length; tabs[n].focus(); sel(n, true);
    });
  });
  if ('IntersectionObserver' in window){
    new IntersectionObserver(function(es){
      es.forEach(function(e){ vis = e.isIntersecting; if (vis && !started) sel(0); kick(); });
    }, {threshold: .2}).observe(root);
  } else { vis = true; sel(0); kick(); }
  document.addEventListener('visibilitychange', kick);
}

/* 极简语法着色：注释、字符串、数字、关键字、函数、类型 */
var LANGS = {
  py:{cm:'#[^\\n]*', kw:'async|await|def|return|for|in|if|else|import|from|as|with|class|None|True|False|not|and|or|raise'},
  java:{cm:'//[^\\n]*', kw:'public|private|protected|final|class|static|volatile|boolean|int|void|new|return|try|catch|throw|if|else'},
  ts:{cm:'//[^\\n]*', kw:'type|export|function|const|let|return|async|await|if|else|new|string|number'},
  sql:{cm:'--[^\\n]*', kw:'SELECT|FROM|JOIN|LEFT|ON|AND|WHERE|GROUP|BY|ORDER|DESC|LIMIT|AS|CREATE|TABLE|NOT|NULL|DEFAULT|PRIMARY|KEY|INSERT|IGNORE|INTO|VALUES|ENGINE'},
  js:{cm:'//[^\\n]*', kw:'const|let|return|function|new'}
};
function lex(src, L){
  var re = new RegExp(
    '(' + L.cm + ')' +
    '|("(?:[^"\\\\\\n]|\\\\.)*"|\'(?:[^\'\\\\\\n]|\\\\.)*\'|`(?:[^`\\\\]|\\\\.)*`)' +
    '|(\\b\\d+(?:\\.\\d+)?\\b)' +
    '|\\b(' + L.kw + ')\\b' +
    '|(@\\w+|\\$[A-Za-z_]\\w*|\\b[A-Za-z_]\\w*(?=\\())' +
    '|(\\b[A-Z]\\w*\\b)', 'g');
  var out = [], last = 0, m, K = ['c','s','n','k','f','t'];
  while ((m = re.exec(src))){
    if (m.index > last) out.push(['', src.slice(last, m.index)]);
    for (var g = 1; g <= 6; g++) if (m[g] != null){ out.push([K[g - 1], m[0]]); break; }
    last = re.lastIndex;
  }
  if (last < src.length) out.push(['', src.slice(last)]);
  return out;
}
function paint(toks, n, caret){
  var out = '', left = n;
  for (var i = 0; i < toks.length && left > 0; i++){
    var s = toks[i][1].length <= left ? toks[i][1] : toks[i][1].slice(0, left);
    left -= s.length;
    out += toks[i][0] ? '<span class="' + toks[i][0] + '">' + esc(s) + '</span>' : esc(s);
  }
  return out + (caret ? '<span class="cur"></span>' : '');
}

var SNIP = [
  {lang:'py', file:'rag/api/ask.py', src:'按RAG毕设后端整理', link:'rag.html',
   cap:'问答接口：先查班级权限，再改写问题、多路召回、RRF融合，候选多才让模型重排，最后SSE流式返回。',
   code:[
    '@router.post("/kb/{kb_id}/ask")',
    'async def ask(kb_id: int, q: Question, user=Depends(current_user)):',
    '    ensure_member(user, kb_id)   # 只能问自己班的知识库',
    '    queries = [q.text] + rewrite(q.text, max_n=3)   # 原问题排第一',
    '    ranked = rrf_merge(',
    '        [recall(kb_id, x) for x in queries], k=60',
    '    )',
    '    if len(ranked) > 5:',
    '        # 0到10打分，低于3分丢掉，最多留5条',
    '        ranked = llm_rerank(q.text, ranked, keep=5, min_score=3)',
    '    # 先发来源片段，再流式输出回答',
    '    return EventSourceResponse(stream_answer(q.text, ranked))'
  ]},
  {lang:'java', file:'CircuitBreaker.java', src:'示意代码', link:'fangcun.html',
   cap:'熔断器：连续失败到上限就停，不空转重试。方寸故事的模型端点池用的是同一个思路。',
   code:[
    'public final class CircuitBreaker {',
    '    private final AtomicInteger fails = new AtomicInteger();',
    '    private volatile boolean open;',
    '    public <T> T call(Supplier<T> task, int limit) {',
    '        if (open) throw new IllegalStateException("熔断中，等人排查");',
    '        try {',
    '            T result = task.get();',
    '            fails.set(0);',
    '            return result;',
    '        } catch (RuntimeException e) {',
    '            if (fails.incrementAndGet() >= limit) open = true;',
    '            throw e;',
    '        }',
    '    }',
    '}'
  ]},
  {lang:'ts', file:'useIngestProgress.ts', src:'按RAG毕设前端整理', link:'rag.html',
   cap:'入库分准备、解析、分析、保存、向量化五段，前端每1.5秒轮询一次，教师能看到卡在哪一步。',
   code:[
    'type Stage = "prepare" | "parse" | "analyze" | "save" | "embed"',
    '  | "done" | "error";',
    '',
    'export function useIngestProgress(docId: string): Stage {',
    '  const [stage, setStage] = useState<Stage>("prepare");',
    '  useEffect(() => {',
    '    const timer = setInterval(async () => {',
    '      const r = await api.get<Progress>(`/docs/${docId}/progress`);',
    '      setStage(r.stage);',
    '      if (["done", "error"].includes(r.stage)) clearInterval(timer);',
    '    }, 1500);',
    '    return () => clearInterval(timer);',
    '  }, [docId]);',
    '  return stage;',
    '}'
  ]},
  {lang:'sql', file:'materials.sql', src:'按RAG毕设整理', link:'rag.html',
   cap:'PostgreSQL存用户、班级、材料、章节和会话；教师只能看到、管理自己班的材料。',
   code:[
    '-- 教师只能看到、管理自己班的材料',
    'SELECT m.id, m.title, m.status, count(ch.id) AS chapters',
    'FROM material m',
    'JOIN class_member cm',
    '  ON cm.class_id = m.class_id',
    ' AND cm.user_id  = $1',
    " AND cm.role     = 'teacher'",
    'LEFT JOIN chapter ch ON ch.material_id = m.id',
    'WHERE m.kb_id = $2',
    'GROUP BY m.id',
    'ORDER BY m.updated_at DESC',
    'LIMIT 50;'
  ]},
  {lang:'sql', file:'submission.sql', src:'示意代码', link:'',
   cap:'用联合主键把“一本书只投一次”落到数据库层：应用层的门禁万一漏了，重复投稿也写不进去。',
   code:[
    'CREATE TABLE submission (',
    '  book_id    BIGINT UNSIGNED NOT NULL,',
    '  channel    VARCHAR(32)     NOT NULL,',
    "  status     ENUM('pending','sent','rejected','signed') NOT NULL,",
    '  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,',
    '  PRIMARY KEY (book_id, channel)   -- 一本书只投一次',
    ') ENGINE = InnoDB;',
    '',
    '-- 重复投稿在数据库层就被挡住',
    'INSERT IGNORE INTO submission (book_id, channel, status)',
    "VALUES (?, ?, 'pending');"
  ]},
  {lang:'js', file:'op_log.js', src:'示意代码', link:'',
   cap:'只追加的操作日志，按天统计Agent写操作的回读结果：一致、不一致、结果不明各有多少。',
   code:[
    '// 按天统计回读结果，最近的在前',
    'db.op_log.aggregate([',
    '  { $match: { storeId: "demo-01", tool: /^cpcPromotion\\./ } },',
    '  { $group: {',
    '      _id: {',
    '        day: { $dateTrunc: { date: "$at", unit: "day" } },',
    '        readback: "$readback"   // 一致、不一致、结果不明',
    '      },',
    '      n: { $sum: 1 }',
    '  } },',
    '  { $sort: { "_id.day": -1 } }',
    ']);'
  ]}
];

var ACT = {m:'模型', c:'代码', h:'人工', x:'插件'};
var TRACE = [
  {title:'外卖运营Agent：一轮诊断', note:'演示数据，门店虚构', link:'waimai.html', end:['已执行，回读一致','done'], steps:[
    {b:'读取门店数据', d:'曝光比上周同期低14.9%，12点起降雨概率70%', a:'c', s:'ok'},
    {b:'诊断，按需读取Skill', d:'load_skill：diagnose、cpc-promotion', a:'m', s:'ok'},
    {b:'给出建议', d:'推广日预算150元改200元，出价0.8元改0.9元', a:'m', s:'ok'},
    {b:'红线检查', d:'金额没超本店上限、门店匹配，放行', a:'c', s:'pass', g:1},
    {b:'运营确认', d:'花钱的改动必须人点：选理由“午高峰前加量、天气”', a:'h', s:'pass', g:1, w:'等运营确认'},
    {b:'插件写入后台，独立回读', d:'回读和目标一致；记下理由，1小时后复查效果', a:'x', s:'pass', g:1}
  ]},
  {title:'采访翻译：一场赛后采访', note:'示意，人名为占位', link:'interview.html', end:['已定稿','done'], steps:[
    {b:'直播录制', d:'每30秒一段录音、每5秒一帧画面', a:'c', s:'ok'},
    {b:'Whisper转写', d:'阵容写进转写提示词，提高选手名识别率', a:'m', s:'ok'},
    {b:'VLM看画面拼图', d:'找到采访镜头，候选受访者2人', a:'m', s:'ok'},
    {b:'确认受访者', d:'多人同框，识别不可靠：不直接进稿，标为待核对', a:'c', s:'wait', g:1},
    {b:'飞书卡片提醒精校', d:'精校页画面随音频进度切换，人工分辨谁在说话', a:'x', l:'飞书', s:'ok'},
    {b:'人工精校定稿', d:'Word稿和投稿包发到飞书话题', a:'h', s:'pass', g:1, w:'等人工精校'}
  ]},
  {title:'方寸故事：一本书的自动链', note:'流程示意', link:'fangcun.html', end:['已投稿，进入回收','done'], steps:[
    {b:'抽参考作品', d:'只从拆解完整、开书不超过1次、未被占用的池子里抽', a:'c', s:'ok'},
    {b:'开书和定名', d:'中度改编开书；生成10个书名候选，模型复评选一个', a:'m', s:'ok'},
    {b:'细纲和正文并行', d:'两个子进程，正文逐章验收，失败稿不进正式路径', a:'m', s:'ok'},
    {b:'重合检测', d:'15字连续重合命中1处，定向改写后通过', a:'c', s:'pass', g:1},
    {b:'投稿门禁', d:'fail-closed：字数、断句、章节齐全，一本书只投一次', a:'c', s:'pass', g:1},
    {b:'回收和日报', d:'审核状态、收益进台账，每天发飞书日报', a:'x', l:'飞书', s:'ok'}
  ]},
  {title:'科研Agent：一次科研任务', note:'星使智算实习，流程示意', link:'about.html#intern', lt:'看实习经历', end:['任务完成','done'], steps:[
    {b:'用户备好输入', d:'按工具清单规定的格式准备', a:'h', s:'ok'},
    {b:'模型选择工具', d:'Function Calling，从预置的科研工具清单里选', a:'m', s:'ok'},
    {b:'调用工具，读结果', d:'每个工具的输入和输出都事先规定好', a:'x', l:'工具', s:'ok'},
    {b:'检索知识库', d:'RAG作为一种工具接进Agent循环', a:'x', l:'工具', s:'ok'},
    {b:'决定下一步', d:'读完结果，继续调用别的工具，或者结束', a:'m', s:'ok'},
    {b:'按既定流程完成任务', d:'结果交回给用户', a:'c', s:'ok'}
  ]}
];

(function(){
  var dev = $('dev'), ai = $('ai'); if (!dev || !ai) return;

  /* 开发：选项卡切换代码片段，逐字打出来 */
  var cdBody = $('cdBody'), cdFile = $('cdFile'), cdSrc = $('cdSrc'), cdCap = $('cdCap'), cdLink = $('cdLink'), devPanel = $('devPanel');
  var devTabs = dev.querySelectorAll('[role="tab"]'), typeTok = 0, CPS = 150;
  function showCode(k){
    var sn = SNIP[k], src = sn.code.join('\n'), toks = lex(src, LANGS[sn.lang]), total = src.length, my = ++typeTok;
    cdFile.textContent = sn.file; cdSrc.textContent = sn.src; cdCap.textContent = sn.cap;
    if (sn.link){ cdLink.hidden = false; cdLink.href = sn.link; } else cdLink.hidden = true;
    devPanel.setAttribute('aria-labelledby', devTabs[k].id);
    cdBody.parentNode.scrollTop = 0; cdBody.parentNode.scrollLeft = 0;
    if (RM){ cdBody.innerHTML = paint(toks, total, false); return 0; }
    var pos = 0, last = 0;
    (function step(now){
      if (my !== typeTok) return;
      if (last) pos += (now - last) / 1000 * CPS;
      last = now;
      var n = Math.floor(pos);
      while (n < total && (src.charAt(n) === ' ' || src.charAt(n) === '\n' && src.charAt(n + 1) === ' ')){ n++; pos++; }
      if (n >= total){ cdBody.innerHTML = paint(toks, total, false); return; }
      cdBody.innerHTML = paint(toks, n, true);
      requestAnimationFrame(step);
    })(0);
    return src.replace(/ {2,}/g, ' ').length / CPS * 1000;
  }
  new Cycler(dev, devTabs, showCode, 3800);

  /* AI落地：选项卡切换项目，一步步跑完一轮，每步标出是谁干的 */
  var trList = $('trList'), trTitle = $('trTitle'), trSt = $('trSt'), trNote = $('trNote'), trLink = $('trLink'), aiPanel = $('aiPanel'), aiDot = $('aiDot');
  var aiTabs = ai.querySelectorAll('[role="tab"]'), trTok = 0, STEP = 640, WAIT = 1500;
  function setSt(t, c){ trSt.textContent = t; trSt.className = 'trace-st ' + (c || ''); aiDot.className = 't-dot ' + (c || ''); }
  function drawTrace(k){
    var tr = TRACE[k];
    trTitle.textContent = tr.title; trNote.textContent = tr.note; trLink.href = tr.link; trLink.textContent = tr.lt || '打开项目页';
    aiPanel.setAttribute('aria-labelledby', aiTabs[k].id);
    trList.innerHTML = tr.steps.map(function(s){
      return '<li class="tr-i' + (s.g ? ' gate' : '') + '"><i class="tr-dot"></i><div><b>' + esc(s.b) + '</b><span>' + esc(s.d) + '</span></div><em class="' + s.a + '">' + esc(s.l || ACT[s.a]) + '</em></li>';
    }).join('');
    return tr;
  }
  function showTrace(k){
    var my = ++trTok, tr = drawTrace(k), items = trList.children;
    if (RM){
      tr.steps.forEach(function(s, i){ items[i].classList.add('on', s.s); });
      setSt(tr.end[0], tr.end[1]); return 0;
    }
    setSt('运行中', 'run');
    var i = 0, ms = 0;
    tr.steps.forEach(function(s){ ms += STEP + (s.w ? WAIT : 0); });
    (function next(){
      if (my !== trTok) return;
      if (i > 0){ var p = items[i - 1]; p.classList.remove('run', 'wait'); p.classList.add(tr.steps[i - 1].s); }
      if (i >= items.length){ setSt(tr.end[0], tr.end[1]); return; }
      var s = tr.steps[i], li = items[i]; i++;
      li.classList.add('on', 'run');
      if (s.w){
        setTimeout(function(){
          if (my !== trTok) return;
          li.classList.remove('run'); li.classList.add('wait'); setSt(s.w, 'wait');
          setTimeout(function(){ if (my !== trTok) return; setSt('运行中', 'run'); next(); }, WAIT);
        }, STEP * .5);
      } else setTimeout(next, STEP);
    })();
    return ms;
  }
  drawTrace(0);
  new Cycler(ai, aiTabs, showTrace, 3400);

  /* 指针跟随的柔光，只在精确指针设备上 */
  if (window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches){
    each([dev, ai], function(c){
      c.addEventListener('pointermove', function(e){
        var r = c.getBoundingClientRect();
        c.style.setProperty('--mx', (e.clientX - r.left).toFixed(0) + 'px');
        c.style.setProperty('--my', (e.clientY - r.top).toFixed(0) + 'px');
      });
    });
  }
})();

/* ───────── 项目色带底部的图案：各用自己系统里的东西 ───────── */
(function(){
  var seed = 7; function rnd(){ seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
  each(document.querySelectorAll('.motif'), function(m){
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
