// 离线启动耗时 A/B 探针：本地桩服务 + headless 浏览器/CDP，交替跑多份脚本，输出各阶段中位数。
//
// 和 perf-probe.mjs 的分工：
//   perf-probe  → 连真实知乎（需登录态），看线上 LCP/CLS 与资源时间线；
//   bench-startup → 不联网、不发请求到知乎，用本地桩页面卡住「TTFB / 回答接口 / /log / CSS」四段延迟，
//                   只比较脚本自身的开销，改一行代码就能复测。
//
// 准备：先拉起带调试端口的 headless 浏览器（不要动日常 profile）
//   msedge --headless=new --remote-debugging-port=9444 \
//          --user-data-dir="%TEMP%\zhbench" --no-first-run --disable-extensions about:blank
//
// 用法（仓库根目录）：
//   node tests/bench-startup.mjs --scripts=v3.base.js,v3.js --runs=6
//   选项：--cdp=9444  --body-kb=12  --answers=20  --css-kb=290  --log-fail  --instrument
//   --instrument 会自动给脚本插入阶段打点（answersDone / pageWritten / bootDone…），
//                两份脚本都会被插桩，比较时才公平。
import { connect, evaluate } from './cdp.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const arg = (n, d) => {
  const hit = argv.find((a) => a.startsWith('--' + n + '='));
  return hit !== undefined ? hit.slice(n.length + 3) : d;
};
const flag = (n) => argv.includes('--' + n);

const scripts = arg('scripts', 'v3.js').split(',').map((s) => path.resolve(s.trim()));
const runs = Number(arg('runs', 6));
const cdpPort = Number(arg('cdp', 9444));
const qid = arg('qid', '2094346656363952002');
const instrument = flag('instrument');

// ---------- 桩服务 ----------
const serverArgs = ['tests/bench-server.mjs', '--port=0'];
for (const k of ['answers', 'body-kb', 'css-kb', 'ans-delay', 'log-delay', 'css-delay']) {
  const v = arg(k);
  if (v != null) serverArgs.push('--' + k + '=' + v);
}
if (flag('log-fail')) serverArgs.push('--log-fail');
if (flag('css-fail')) serverArgs.push('--css-fail');

const server = spawn(process.execPath, serverArgs, { cwd: path.dirname(import.meta.dirname), stdio: ['ignore', 'pipe', 'inherit'] });
const port = await new Promise((res, rej) => {
  const timer = setTimeout(() => rej(new Error('桩服务启动超时')), 8000);
  server.stdout.on('data', (b) => {
    const m = /bench server on (\d+)/.exec(String(b));
    if (m) { clearTimeout(timer); res(Number(m[1])); }
  });
});
const cfg = await (await fetch('http://127.0.0.1:' + port + '/__cfg')).json();
const url = 'http://127.0.0.1:' + port + '/question/' + qid;

// ---------- 可选：自动插桩 ----------
const ANCHORS = [
  ['  if (window.__zhOldReaderBooted) return;', 'boot', 'before'],
  ['  function startReader() {\n    if (busy || converted) return;', 'startReader', 'after'],
  ['    writeBootSkeleton();', 'beforeSkeletonWrite', 'before'],
  ['    writeBootSkeleton();', 'afterSkeletonWrite', 'after'],
  ['      first = await fetchAnswerPage(qid, 0, CFG.PAGE_SIZE);', 'answersSent', 'before'],
  ['      first = await fetchAnswerPage(qid, 0, CFG.PAGE_SIZE);', 'answersDone', 'after'],
  ['      first = await pre.first;', 'answersSent', 'before'],
  ['      first = await pre.first;', 'answersDone', 'after'],
  ['    var page =\n', 'cssReady', 'before'],
  ['    // ---------- 17. 替换整页 ----------', 'pageBuilt', 'before'],
  ['    // 新文档里这些引用都失效了', 'pageWritten', 'before'],
  ['    ensureBaseCss();', 'renderDone', 'before'],
  ["    if (reachedEnd) updateMoreButtons('end');", 'bootDone', 'after']
];
function instrumentSrc(src) {
  let s = src;
  const items = ANCHORS.map(([anchor, name, pos]) => ({ anchor, name, pos, at: s.indexOf(anchor) }))
    .filter((m) => m.at >= 0)
    // 从后往前插；同一位置先插 'after' 再插 'before'，否则偏移会串位
    .sort((a, b) => b.at - a.at || (a.pos === b.pos ? 0 : a.pos === 'after' ? -1 : 1));
  for (const m of items) {
    const text = '    window.__mk && window.__mk(\'' + m.name + '\');\n';
    s = m.pos === 'before'
      ? s.slice(0, m.at) + text + s.slice(m.at)
      : s.slice(0, m.at + m.anchor.length) + '\n' + text + s.slice(m.at + m.anchor.length);
  }
  return s.replace("(function () {\n  'use strict';",
    "(function () {\n  'use strict';\n  window.__marks = window.__marks || [];\n  window.__mk = function (n) { window.__marks.push([n, Math.round(performance.now() * 10) / 10]); };");
}

const srcs = scripts.map((s) => {
  const raw = fs.readFileSync(s, 'utf8');
  return instrument ? instrumentSrc(raw) : raw;
});

const PROBE = `(function(){
  window.__ev = [];
  function rec(n){ window.__ev.push([n, Math.round(performance.now())]); }
  try {
    new MutationObserver(function(){
      if (!window.__t1 && document.getElementById('zh-boot')) { window.__t1 = 1; rec('skeleton'); }
      if (!window.__t2 && document.querySelector('.zh-question-answer-wrapper')) { window.__t2 = 1; rec('answers'); }
      if (!window.__t3 && document.querySelector('.zu-top')) { window.__t3 = 1; rec('shell'); }
    }).observe(document, {childList:true, subtree:true});
  } catch(e){}
  try { new PerformanceObserver(function(l){ l.getEntries().forEach(function(e){ if(!e.hadRecentInput) window.__cls=(window.__cls||0)+e.value; }); }).observe({type:'layout-shift', buffered:true}); } catch(e){}
  try { new PerformanceObserver(function(l){ var es=l.getEntries(); if(es.length) window.__lcp=Math.round(es[es.length-1].startTime); }).observe({type:'largest-contentful-paint', buffered:true}); } catch(e){}
})();`;

// ---------- CDP ----------
const c = await connect(cdpPort, /about:blank|127\.0\.0\.1/);
await c.send('Page.enable');
await c.send('Runtime.enable');
await c.send('Network.enable');
await c.send('Network.setCacheDisabled', { cacheDisabled: true });

const pick = (ev, n) => { const e = (ev || []).find((x) => x[0] === n); return e ? e[1] : null; };

async function oneRun(idx) {
  await c.send('Page.navigate', { url: 'about:blank' });
  await new Promise((r) => setTimeout(r, 100));
  const p1 = await c.send('Page.addScriptToEvaluateOnNewDocument', { source: PROBE });
  const p2 = await c.send('Page.addScriptToEvaluateOnNewDocument', { source: '//# sourceURL=zh-bench.user.js\n' + srcs[idx] });
  await c.send('Page.navigate', { url });
  let last = null;
  for (let i = 0; i < 1200; i++) {
    await new Promise((r) => setTimeout(r, 10));
    const s = await evaluate(c, `JSON.stringify({ok: document.querySelectorAll('.zh-question-answer-wrapper').length>0, err: ((document.querySelector('.zh-boot-err')||{}).textContent||'')})`);
    if (!s.value) continue;
    last = JSON.parse(s.value);
    if (last.ok || last.err) break;
  }
  await new Promise((r) => setTimeout(r, 450));   // 等 /log、评论数、图片 settle
  const data = await evaluate(c, `JSON.stringify({
    ev: window.__ev || [], marks: window.__marks || [],
    lcp: window.__lcp || 0, cls: +(window.__cls||0).toFixed(4),
    paint: (function(){var o={};performance.getEntriesByType('paint').forEach(function(e){o[e.name]=Math.round(e.startTime);});return o;})(),
    res: performance.getEntriesByType('resource').filter(function(e){return /answers\\?|\\/log|z\\.[0-9a-f]+\\.css/.test(e.name);})
      .map(function(e){return {k:/answers\\?/.test(e.name)?'api':(/\\/log/.test(e.name)?'log':'css'), s:Math.round(e.startTime), d:Math.round(e.duration), ds:e.decodedBodySize};})
  })`);
  await c.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: p1.identifier });
  await c.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: p2.identifier });
  const o = JSON.parse(data.value || '{}');
  const api = (o.res || []).find((x) => x.k === 'api') || {};
  const mark = (n) => pick(o.marks, n);
  return {
    ok: last && last.ok, err: last && last.err,
    lcp: o.lcp, fcp: o.paint && o.paint['first-contentful-paint'], cls: o.cls,
    skeletonAt: pick(o.ev, 'skeleton'), answersAt: pick(o.ev, 'answers'),
    requests: (o.res || []).length,
    reqBytes: (o.res || []).reduce((n, x) => n + (x.ds || 0), 0),
    shellAt: pick(o.ev, 'shell'),
    apiEnd: api.s != null ? api.s + api.d : null, apiDur: api.d,
    m: {
      answersDone: mark('answersDone'), pageBuilt: mark('pageBuilt'), pageWritten: mark('pageWritten'),
      renderDone: mark('renderDone'), bootDone: mark('bootDone')
    }
  };
}

const results = scripts.map(() => []);
for (let i = 0; i < runs; i++) for (let k = 0; k < scripts.length; k++) results[k].push(await oneRun(k));
c.close();
server.kill();

const med = (xs) => { const a = xs.filter((x) => x != null && !isNaN(x)).sort((p, q) => p - q); return a.length ? +a[Math.floor(a.length / 2)].toFixed(1) : null; };
const spread = (xs) => { const a = xs.filter((x) => x != null).sort((p, q) => p - q); return a.length ? [a[0], a[a.length - 1]] : null; };

const report = scripts.map((s, k) => {
  const r = results[k];
  const delta = (a, b) => med(r.map((x) => (x.m[a] != null && x.m[b] != null ? +(x.m[b] - x.m[a]).toFixed(1) : null)));
  return {
    script: path.basename(s),
    ok: r.filter((x) => x.ok).length + '/' + r.length,
    errors: [...new Set(r.map((x) => x.err).filter(Boolean))],
    med: {
      skeletonAt: med(r.map((x) => x.skeletonAt)),
      answersAt: med(r.map((x) => x.answersAt)),
      shellAt: med(r.map((x) => x.shellAt)),
      apiEnd: med(r.map((x) => x.apiEnd)),
      apiDur: med(r.map((x) => x.apiDur)),
      postApiToAnswers: med(r.map((x) => (x.answersAt != null && x.apiEnd != null ? x.answersAt - x.apiEnd : null))),
      lcp: med(r.map((x) => x.lcp)),
      fcp: med(r.map((x) => x.fcp)),
      cls: med(r.map((x) => x.cls)),
      requests: med(r.map((x) => x.requests)),
      reqKb: med(r.map((x) => (x.reqBytes || 0) / 1024)),
      docWriteMs: delta('pageBuilt', 'pageWritten'),
      renderMs: delta('answersDone', 'bootDone')
    }
  };
});

// 配对差：同一轮内 A、B 相邻跑，抵消机器漂移；负值 = 第二个脚本更快
const paired = {};
if (scripts.length === 2) {
  const keys = ['postApiToAnswers', 'answersAt', 'lcp'];
  for (const k of keys) {
    const ds = [];
    for (let i = 0; i < runs; i++) {
      const a = results[0][i], b = results[1][i];
      const va = k === 'postApiToAnswers' ? (a.answersAt - a.apiEnd) : a[k];
      const vb = k === 'postApiToAnswers' ? (b.answersAt - b.apiEnd) : b[k];
      if (va != null && vb != null && !isNaN(va) && !isNaN(vb)) ds.push(+(vb - va).toFixed(1));
    }
    ds.sort((x, y) => x - y);
    paired[k] = { medianDelta: ds.length ? ds[Math.floor(ds.length / 2)] : null, spread: ds.length ? [ds[0], ds[ds.length - 1]] : null };
  }
}

console.log(JSON.stringify({ cfg, url, runs, instrument, report, paired }, null, 1));
