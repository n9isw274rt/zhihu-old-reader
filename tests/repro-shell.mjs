// 回归测试：首屏不能被 /log（页头页脚）拖住
// 手法：/log 故意慢 2.8s，回答接口 20ms 就回来（jsdom 不会触发 CSS link 的 load，首屏会等满 1.2s 上限）。断言回答先出现（此时页头还是占位），
// 之后 /log 回来再把页头页脚补进占位，且 CSS 文件名跟着换成 /log 给的那份。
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
const shellHtml = '<html><head><link rel="stylesheet" href="/static/revved/-/css/z.abcdef.css"></head><body>' +
  '<div class="zu-top">SHELLTOP</div><div id="zh-footer">SHELLFOOT</div></body></html>';

function makeFetch(logMode) {
  return (url) => {
    url = String(url);
    if (/\/answers\?/.test(url) && /comment_count/.test(decodeURIComponent(url))) {
      // 评论数那条：慢一点，验证它不挡首屏
      return sleep(300).then(() => ({ ok: true, status: 200, json: async () => ({ data: answers.map((a) => ({ id: a.id, comment_count: a.comment_count })) }) }));
    }
    if (/\/answers\?/.test(url)) {
      return sleep(20).then(() => ({ ok: true, status: 200, json: async () => answerJson }));
    }
    if (/\/log$/.test(url)) {
      if (logMode === 'fail') return sleep(2800).then(() => { throw new Error('log failed'); });
      return sleep(2800).then(() => ({ ok: true, status: 200, text: async () => shellHtml }));
    }
    return Promise.resolve({ ok: false, status: 403, json: async () => ({}), text: async () => '' });
  };
}

async function run(logMode) {
  const dom = new JSDOM('<!DOCTYPE html><html><head><title>问题</title></head><body><h1>问题</h1></body></html>',
    { url: 'https://www.zhihu.com/question/123456', runScripts: 'dangerously', pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = () => {};
  w.fetch = makeFetch(logMode);
  w.eval(src);
  const d = w.document;

  // 等首屏回答出现，记下那一刻的状态
  let firstSeen = null;
  for (let i = 0; i < 100; i++) {
    await sleep(10);
    const n = d.querySelectorAll('.zh-question-answer-wrapper').length;
    if (n > 0) { firstSeen = { n, top: !!d.querySelector('.zu-top'), slot: !!d.getElementById('zh-shell-top'), t: i * 10 }; break; }
  }
  check(`[${logMode}] 回答先出现`, !!firstSeen, '首屏一直没出现');
  if (firstSeen) {
    check(`[${logMode}] 首屏时不依赖页头`, !firstSeen.top, '页头先于回答出现，说明还在等 /log');
    if (logMode !== 'fail') check(`[${logMode}] 慢页头期间有等高占位`, firstSeen.slot, '没有占位，页头后补会顶动正文');
  }
  check(`[${logMode}] 首屏按质量排序`, (d.querySelector('.zh-question-answer-wrapper').getAttribute('data-aid') || '') === '12',
    String(d.querySelector('.zh-question-answer-wrapper') && d.querySelector('.zh-question-answer-wrapper').getAttribute('data-aid')));



  // 模拟兜底 CSS 常量 404：这时候 /log 里的真实文件名才有用
  if (logMode === 'cssfail') {
    const link = d.querySelector('link[data-zh-css]');
    if (link) link.dispatchEvent(new w.Event('error'));
  }

  await sleep(2800);
  check(`[${logMode}] 回答数不变`, d.querySelectorAll('.zh-question-answer-wrapper').length === 3,
    String(d.querySelectorAll('.zh-question-answer-wrapper').length));

  if (logMode === 'fail') {
    check('[fail] 页头占位被撤掉', !d.getElementById('zh-shell-top'), '失败后还留着空白占位');
  } else {
    check('[ok] 页头补进来了', (d.querySelector('.zu-top') || {}).textContent === 'SHELLTOP', (d.querySelector('.zu-top') || {}).textContent || 'missing');
    check('[ok] 页脚补进来了', !!d.getElementById('zh-footer'));
    check('[ok] 占位已消失', !d.getElementById('zh-shell-top'));

    check('[ok] 正文仍在页头之后', !!(d.querySelector('.zu-top') && d.querySelector('.zu-top').nextElementSibling &&
      /zu-main/.test(d.querySelector('.zu-top').nextElementSibling.className || '')),
      (d.querySelector('.zu-top') && d.querySelector('.zu-top').nextElementSibling || {}).className || 'missing');
  }

  if (logMode === 'cssfail') {
    check('[cssfail] 常量 404 后换成 /log 的文件名', /z\.abcdef\.css/.test((d.querySelector('link[data-zh-css]') || {}).getAttribute('href') || ''),
      (d.querySelector('link[data-zh-css]') || {}).getAttribute('href') || '');
  }
  check(`[${logMode}] 正文图片带懒加载`, [...d.querySelectorAll('.zm-item-rich-text img')].every((i) => i.getAttribute('loading') === 'lazy'));

  dom.window.close();
}

await run('ok');
await run('fail');
await run('cssfail');

console.log(results.map((r) => r[0] + '  ' + r[1] + (r[2] ? '   [' + r[2] + ']' : '')).join('\n'));
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log('FAILED=' + failed);
process.exit(failed ? 1 : 0);




