// 回归测试：内置页头/页脚 + 首屏不再依赖 /log
//
// 3.1.0 之前页头/页脚是抓 /question/<qid>/log 拿的，为了不挡首屏还得先摆一个 46px 等高占位、
// 等 /log 回来再原地替换。现在页头/页脚是内置常量：
//   - 骨架阶段（zh-boot）不出现页头，整页渲染时一次性出现（视觉上只有一次换页）；
//   - 正常访问一次 /log 都不发；只有写死的 z.css 地址失效时才去 /log 学一次正确地址。
import { JSDOM } from 'jsdom';
import fs from 'node:fs';

const SRC = process.argv[2] || './v3.js';
const src = fs.readFileSync(SRC, 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, cond, extra) => results.push([cond ? 'PASS' : 'FAIL', name, cond ? '' : (extra || '')]);

const answers = [
  { id: 11, content: '<p>第一条回答</p><img src="https://pic1.zhimg.com/a_r.jpg" data-rawwidth="800" data-rawheight="600" data-original="https://pic1.zhimg.com/a.jpg">', voteup_count: 8, updated_time: 1700000000, comment_count: 2, author: { name: '甲', url_token: 'jia' } },
  { id: 12, content: '<p>第二条回答</p>', voteup_count: 99, updated_time: 1690000000, comment_count: 0, author: { name: '乙', url_token: 'yi' } },
  { id: 13, content: '<p>第三条回答</p>', voteup_count: 50, updated_time: 1680000000, comment_count: 1, author: { name: '丙', url_token: 'bing' } },
];
const answerJson = {
  data: answers.map((a) => Object.assign({ question: { title: '测试问题' } }, a)),
  paging: { totals: 3, is_end: true },
};
const REAL_CSS = '/static/revved/-/css/z.abcdef.css';
const shellHtml = '<html><head><link rel="stylesheet" href="' + REAL_CSS + '"></head><body>' +
  '<div class="zu-top">SHELLTOP</div><div id="zh-footer">SHELLFOOT</div></body></html>';

function makeFetch(mode, calls) {
  return (url) => {
    url = String(url);
    calls.push(url);
    if (/\/answers\?/.test(url) && /comment_count/.test(decodeURIComponent(url))) {
      // 评论数那条：慢一点，验证它不挡首屏（现在还会延到空闲时发）
      return sleep(300).then(() => ({ ok: true, status: 200, json: async () => ({ data: answers.map((a) => ({ id: a.id, comment_count: a.comment_count })) }) }));
    }
    if (/\/answers\?/.test(url)) {
      return sleep(20).then(() => ({ ok: true, status: 200, json: async () => answerJson }));
    }
    if (/\/static\/revved\/-\/css\/z\.[0-9a-f]+\.css/.test(url)) {
      if (mode === 'cssfail') return sleep(20).then(() => ({ ok: false, status: 404, text: async () => '' }));
      return sleep(20).then(() => ({ ok: true, status: 200, text: async () => ('body{color:#222}' + '{a:b}'.repeat(500)) }));
    }
    if (/\/log$/.test(url)) {
      // 只有「z.css 地址失效」时才应该走到这里
      return sleep(150).then(() => ({ ok: true, status: 200, text: async () => shellHtml }));
    }
    return Promise.resolve({ ok: false, status: 403, json: async () => ({}), text: async () => '' });
  };
}

async function run(mode) {
  const dom = new JSDOM('<!DOCTYPE html><html><head><title>问题</title></head><body><h1>问题</h1></body></html>',
    { url: 'https://www.zhihu.com/question/123456', runScripts: 'dangerously', pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = () => {};
  const calls = [];
  w.fetch = makeFetch(mode, calls);
  w.eval(src);
  const d = w.document;

  // 骨架阶段：只有 zh-boot，不能有页头（视觉一致性：页头只在整页渲染时出现）
  await sleep(10);
  const bootAt = !!d.getElementById('zh-boot');
  if (bootAt) check(`[${mode}] 骨架阶段没有页头`, !d.querySelector('.zu-top'), '骨架上就有页头，换页时页头会闪一下');

  // 等首屏回答出现，记下那一刻的状态
  let firstSeen = null;
  for (let i = 0; i < 200; i++) {
    await sleep(10);
    const n = d.querySelectorAll('.zh-question-answer-wrapper').length;
    if (n > 0) { firstSeen = { n, top: !!d.querySelector('.zu-top'), foot: !!d.getElementById('zh-footer'), slot: !!d.getElementById('zh-shell-top'), t: i * 10 }; break; }
  }
  check(`[${mode}] 回答渲染出来了`, !!firstSeen, '首屏一直没出现');
  if (firstSeen) {
    check(`[${mode}] 页头跟正文同时出现`, firstSeen.top && firstSeen.foot, '整页渲染时页头/页脚应该一起到位');
    check(`[${mode}] 没有等高占位残留`, !firstSeen.slot, '还有 zh-shell-top 占位');
    check(`[${mode}] 页头是 body 直接子元素`, d.body.children[0] === d.querySelector('.zu-top'),
      (d.body.children[0] || {}).className || 'missing');
    check(`[${mode}] 页头是内置的（不是 /log 的 SHELLTOP）`, (d.querySelector('.zu-top') || {}).textContent !== 'SHELLTOP',
      (d.querySelector('.zu-top') || {}).textContent || 'missing');
    check(`[${mode}] 页头是蓝底白字`, (function () {
      var top = d.querySelector('.zu-top');
      if (!top) return false;
      var bg = w.getComputedStyle(top).backgroundColor || '';
      var logo = d.querySelector('.zu-top .zh-top-logo');
      var color = logo ? (w.getComputedStyle(logo).color || '') : '';
      return /rgb\(14,\s*110,\s*184\)/.test(bg) && /rgb\(255,\s*255,\s*255\)/.test(color);
    })(), '页头底色/字色不是 2014 的蓝白配色');
    check(`[${mode}] 页头有搜索框和导航`, !!d.querySelector('.zu-top .zu-top-search') && !!d.querySelector('.zu-top .zu-top-nav'));
    check(`[${mode}] 页头没有提问按钮`, !d.querySelector('.zu-top .zh-top-ask'));
    check(`[${mode}] 页头有退出旧版入口`, !!d.querySelector('.zu-top .zh-exit'));
  }
  check(`[${mode}] 首屏按质量排序`,
    (d.querySelector('.zh-question-answer-wrapper') || { getAttribute: () => '' }).getAttribute('data-aid') === '12',
    String((d.querySelector('.zh-question-answer-wrapper') || { getAttribute: () => '' }).getAttribute('data-aid')));

  // 记录渲染完成后的 body 结构，之后不允许再变（页头晚到=位移）
  const snapshot = [].map.call(d.body.children, (el) => (el.className || el.id || el.tagName)).join('|');

  // 模拟兜底 CSS 常量 404
  const link = d.querySelector('link[data-zh-css]');
  if (mode === 'cssfail') {
    check(`[${mode}] CSS 内联失败才退回外链`, !!link, '没有 data-zh-css 外链');
    if (link) link.dispatchEvent(new w.Event('error'));
  }

  await sleep(600);

  check(`[${mode}] 回答数不变`, d.querySelectorAll('.zh-question-answer-wrapper').length === 3,
    String(d.querySelectorAll('.zh-question-answer-wrapper').length));

  const after = [].map.call(d.body.children, (el) => (el.className || el.id || el.tagName)).join('|');
  check(`[${mode}] 渲染完成后 body 结构不再变化（无位移）`, after === snapshot, snapshot + ' => ' + after);

  const logCalls = calls.filter((u) => /\/log$/.test(u)).length;
  if (mode === 'ok') {
    check('[ok] 正常访问不请求 /log', logCalls === 0, '发了 ' + logCalls + ' 条 /log');
    check('[ok] z.css 内联成功', !!d.querySelector('style[data-zh-main-css]'), '没有内联 style');
  }
  if (mode === 'cssfail') {
    check('[cssfail] 常量 404 后去 /log 学地址', logCalls >= 1, '没有去 /log，W' + ' 永远修不好地址');
    check('[cssfail] 学到的地址换到了外链上', new RegExp(REAL_CSS.replace(/[.]/g, '\\.')).test((d.querySelector('link[data-zh-css]') || {}).getAttribute('href') || ''),
      (d.querySelector('link[data-zh-css]') || {}).getAttribute('href') || '');
    check('[cssfail] 补了 BASE_CSS 兜底', !!d.getElementById('zh-base-css'));
  }
  check(`[${mode}] 正文图片带懒加载`, [...d.querySelectorAll('.zm-item-rich-text img')].every((i) => i.getAttribute('loading') === 'lazy'));

  // 分享必须给出「能定位到这条回答」的完整链接：脚本只接管 /question/<qid>/answer/<aid>
  // （@match 与 routeKind 都是这个形状），短链 /answer/<aid> 会落到知乎原版页面、接不上旧版阅读器。
  const shareBtns = [...d.querySelectorAll('.meta-share')];
  check(`[${mode}] 每条回答都有分享按钮`, shareBtns.length === 3, String(shareBtns.length));
  check(`[${mode}] 分享链接带 question 且指向当前回答`, shareBtns.length > 0 && shareBtns.every((b) => {
    const aid = b.closest('.zm-item-answer').getAttribute('data-aid');
    const want = 'https://www.zhihu.com/question/123456/answer/' + aid;
    return b.getAttribute('data-url') === want && b.getAttribute('href') === want;
  }), shareBtns.map((b) => b.getAttribute('data-url')).join(' , '));
  // 其余按钮语义是「在原站操作（需登录）」，必须保持短链，否则跳过去还是旧版阅读器、点不到原站功能
  const otherBtns = [...d.querySelectorAll('.zm-item-meta .meta-item:not(.meta-share), .zm-item-meta .meta-time')];
  check(`[${mode}] 其余按钮保持短链（跳原站操作）`,
    otherBtns.length > 0 && otherBtns.every((b) => /^https:\/\/www\.zhihu\.com\/answer\/\d+$/.test(b.getAttribute('href') || '')),
    otherBtns.map((b) => b.getAttribute('href')).join(' , '));

  dom.window.close();
}

await run('ok');
await run('cssfail');

console.log(results.map((r) => r[0] + '  ' + r[1] + (r[2] ? '   [' + r[2] + ']' : '')).join('\n'));
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log('FAILED=' + failed);
process.exit(failed ? 1 : 0);
