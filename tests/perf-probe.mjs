// 加载时间线探针：注入指定脚本，导航到问题页，记录骨架/回答/头尾/CSS 的出现时刻
// 用法（仓库根目录）：node tests/perf-probe.mjs [脚本路径] [--nocache] [--settle=6000] [label]
import { connect, evaluate } from './cdp.mjs';
import fs from 'node:fs';

const argv = process.argv.slice(2);
const scriptPath = argv.find((a) => !a.startsWith('--')) || './v3.js';
const label = argv.filter((a) => !a.startsWith('--'))[1] || scriptPath;
const nocache = argv.includes('--nocache');
const settle = Number((argv.find((a) => a.startsWith('--settle=')) || '--settle=6000').split('=')[1]);
const url = 'https://www.zhihu.com/question/2094346656363952002';
const src = fs.readFileSync(scriptPath, 'utf8');

const c = await connect(Number(process.env.ZH_CDP_PORT) || 9222, /zhihu\.com/);
await c.send('Page.enable');
await c.send('Runtime.enable');
await c.send('Network.enable');
await c.send('Performance.enable');
await c.send('Network.setCacheDisabled', { cacheDisabled: nocache });
const t0 = Date.now();
const token = 'p' + t0;
await c.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `window.__probeToken = ${JSON.stringify(token)};
window.__cls = 0; window.__clsList = []; window.__lcp = 0; window.__ev = [];
function __rec(n) { window.__ev.push([n, Math.round(performance.now())]); }
try {
  new MutationObserver(function (ms) {
    ms.forEach(function (m) {
      Array.prototype.forEach.call(m.addedNodes, function (n) {
        if (!n || n.nodeType !== 1) return;
        if ((n.classList && n.classList.contains('zu-top')) || (n.querySelector && n.querySelector('.zu-top'))) __rec('zu-top');
        if (n.id === 'zh-question-answer-wrap') __rec('answer-wrap');
        if (n.id === 'zh-shell-top') __rec('slot');
      });
      Array.prototype.forEach.call(m.removedNodes, function (n) {
        if (n && n.id === 'zh-shell-top') __rec('slot-removed');
      });
    });
  }).observe(document, { childList: true, subtree: true });
} catch (e) {}
try {
  document.addEventListener('load', function (e) { if (e.target && e.target.tagName === 'LINK') __rec('css-load'); }, true);
  document.addEventListener('error', function (e) { if (e.target && e.target.tagName === 'LINK') __rec('css-error'); }, true);
} catch (e) {}
try {
  new PerformanceObserver(function (l) {
    l.getEntries().forEach(function (e) { if (!e.hadRecentInput) { window.__cls += e.value; window.__clsList.push([Math.round(e.startTime), +e.value.toFixed(4), (e.sources||[]).map(function(s){return (s.node&&s.node.nodeName)||'';}).join(',')]); } });
  }).observe({ type: 'layout-shift', buffered: true });
} catch (e) {}
try {
  new PerformanceObserver(function (l) {
    var es = l.getEntries(); if (es.length) window.__lcp = Math.round(es[es.length-1].startTime);
  }).observe({ type: 'largest-contentful-paint', buffered: true });
} catch (e) {}`,
});
await c.send('Page.addScriptToEvaluateOnNewDocument', { source: src });

await c.send('Page.navigate', { url });

const seen = { boot: null, ans1: null, ans20: null, shell: null, css: null, nav: null };
let last = null;
for (let i = 0; i < 600; i++) {
  await new Promise((r) => setTimeout(r, 25));
  const s = await evaluate(c, `(() => {
    if (window.__probeToken !== ${JSON.stringify(token)}) return null;   // 导航还没提交，读到的是上一页
    const q = (s) => document.querySelector(s);
    const css = q('link[data-zh-css]');
    return JSON.stringify({
      t: Math.round(performance.now()),
      boot: !!q('#zh-boot'),
      ans: document.querySelectorAll('.zh-question-answer-wrapper').length,
      shell: !!q('.zu-top'),
      footer: !!q('#zh-footer'),
      shellSlot: !!q('#zh-shell-top'),
      css: !!(css && css.sheet),
      nav: !!q('.zh-nav') || !!q('.zh-home-top'),
      title: document.title,
      h1: (q('.zu-question-big-title') || {}).textContent || '',
      imgs: document.querySelectorAll('.zm-item-rich-text img').length,
      err: (q('.zh-boot-err') || {}).textContent || ''
    });
  })()`);
  if (s.error || s.value == null) continue;
  const o = JSON.parse(s.value);
  last = o;
  if (seen.boot == null && o.boot) seen.boot = o.t;
  if (seen.ans1 == null && o.ans > 0 && !o.boot) seen.ans1 = o.t;
  if (seen.ans20 == null && o.ans >= 20 && !o.boot) seen.ans20 = o.t;
  if (seen.shell == null && o.shell) seen.shell = o.t;
  if (seen.css == null && o.css) seen.css = o.t;
  if (seen.nav == null && o.nav) seen.nav = o.t;
  if (o.err) break;
  if (seen.ans20 != null && (seen.shell != null || !o.shellSlot)) break;
}

await new Promise((r) => setTimeout(r, settle));

const perf = await evaluate(c, `JSON.stringify({
  paint: performance.getEntriesByType('paint').map(p => ({ n: p.name, t: Math.round(p.startTime) })),
  lcp: window.__lcp || null,
  cls: +(window.__cls || 0).toFixed(4),
  clsList: window.__clsList || [],
  events: window.__ev || [],
  res: performance.getEntriesByType('resource')
    .filter(e => /answers\\?|\\/log|z\\.[0-9a-f]+\\.css|zhihu\\.com\\/question/.test(e.name))
    .map(e => ({ n: e.name.replace('https://www.zhihu.com','').slice(0,120), start: Math.round(e.startTime), dur: Math.round(e.duration), transfer: e.transferSize, enc: e.encodedBodySize, dec: e.decodedBodySize })),
  nav: (() => { const n = performance.getEntriesByType('navigation')[0] || {}; return { dcl: Math.round(n.domContentLoadedEventEnd||0), load: Math.round(n.loadEventEnd||0) }; })(),
  domNodes: document.getElementsByTagName('*').length,
  answers: document.querySelectorAll('.zh-question-answer-wrapper').length,
  shell: !!document.querySelector('.zu-top'),
  shellSlot: !!document.getElementById('zh-shell-top'),
  cssHref: (document.querySelector('link[data-zh-css]')||{}).href || '',
  navPanel: !!document.querySelector('.zh-nav')
})`);

const metrics = (await c.send('Performance.getMetrics')).metrics.filter((x) => /TaskDuration|ScriptDuration|LayoutDuration|RecalcStyleDuration/.test(x.name));
const calls = c.events.filter((e) => e.method === 'Runtime.consoleAPICalled' && e.params.type !== 'log').slice(-10).map((e) => e.params.type + ' ' + (e.params.args || []).map((a) => a.value || (a.description || '').slice(0, 120)).join(' '));
const excs = c.events.filter((e) => e.method === 'Runtime.exceptionThrown').map((e) => ((e.params.exceptionDetails.exception || {}).description || e.params.exceptionDetails.text || '').slice(0, 200));

console.log(JSON.stringify({ label, nocache, wall: Date.now() - t0, seen, last, perf: JSON.parse(perf.value || '{}'), metrics, calls, excs }, null, 1));
c.close();
