// 回归测试：/answer/<id> 永久链接的定位校正
//
// 背景（真机踩到的）：目标上方的图如果缺 data-rawwidth/height，applyImgSize 不会写死宽高，
// 图加载完上方内容整体下移，位置就偏了。第一版校正有个致命判断错误——
// 用「scrollY 与落地时的差值 < 8px」来判断用户有没有滚走，但上方布局变化本身就会改 scrollY
// （实测滚动锚定把 scrollY 顺带改了 141px），于是恰好在最需要校正的时候误判成「用户已滚走」而不校正。
//
// 现在改成：只看显式输入信号（wheel / touchmove / 滚动键 / mousedown），并且只等目标上方的图。
// jsdom 不下载图片、getBoundingClientRect 恒为 0，所以这里只验「该不该再跳一次」的判定逻辑，
// 真实偏移量仍要按 doc/testing.md 在真机上确认。
import { JSDOM } from 'jsdom';
import fs from 'node:fs';

const SRC = process.argv[2] || './v3.js';
const src = fs.readFileSync(SRC, 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, cond, extra) => results.push([cond ? 'PASS' : 'FAIL', name, cond ? '' : (extra || '')]);

const QID = 123456;
const TARGET = 222;
const answers = [111, 222, 333].map((id) => ({
  id,
  content: `<p>回答 ${id}</p><img id="img-${id}" src="https://pic1.zhimg.com/${id}.jpg">`,
  voteup_count: 1,
  updated_time: 1700000000,
  comment_count: 0,
  author: { name: '甲' + id, url_token: 'u' + id }
}));
const answerJson = {
  data: answers.map((a) => Object.assign({ question: { title: '定位测试' } }, a)),
  paging: { totals: 3, is_end: true }
};

async function boot() {
  const dom = new JSDOM('<!DOCTYPE html><html><head><title>问题</title></head><body></body></html>', {
    url: `https://www.zhihu.com/question/${QID}/answer/${TARGET}`,
    runScripts: 'dangerously',
    pretendToBeVisual: true
  });
  const w = dom.window;
  const calls = [];
  w.scrollTo = function () { calls.push(Array.prototype.slice.call(arguments)); };
  // jsdom 不下载图片，complete 不可靠：统一报「没加载完」，让待校正集合非空
  Object.defineProperty(w.HTMLImageElement.prototype, 'complete', { get: () => false, configurable: true });
  w.fetch = (url) => {
    url = String(url);
    if (/\/answers\?/.test(url)) return sleep(10).then(() => ({ ok: true, status: 200, json: async () => answerJson }));
    if (/z\.[0-9a-f]+\.css/.test(url)) {
      return sleep(10).then(() => ({ ok: true, status: 200, text: async () => ('body{color:#222}' + '{a:b}'.repeat(500)) }));
    }
    return Promise.resolve({ ok: false, status: 403, json: async () => ({}), text: async () => '' });
  };
  w.eval(src);
  const d = w.document;
  let rendered = false;
  for (let i = 0; i < 300; i++) {
    await sleep(10);
    if (d.querySelectorAll('.zm-item-answer').length >= 3) { rendered = true; break; }
  }
  return { dom, w, d, calls, rendered };
}

const fire = (w, el, type) => el.dispatchEvent(new w.Event(type));

// ---------- 场景 1：没有用户输入，上方图片加载完应该校正 ----------
{
  const { dom, w, d, calls, rendered } = await boot();
  check('S1 回答渲染出来了', rendered, '首屏一直没出现');
  if (rendered) {
    check('S1 目标回答存在', !!d.getElementById('answer-' + TARGET));
    check('S1 初始定位跳了一次', calls.length === 1, 'scrollTo 调用数=' + calls.length);

    fire(w, d.getElementById('img-111'), 'load');   // 目标上方的图
    await sleep(250);
    check('S1 上方图片加载完后校正一次', calls.length === 2, 'scrollTo 调用数=' + calls.length);

    // 全部 settle 之后就该收工，再触发也不该再跳
    fire(w, d.getElementById('img-111'), 'load');
    await sleep(250);
    check('S1 收工后不再重复校正', calls.length === 2, 'scrollTo 调用数=' + calls.length);
  }
  dom.window.close();
}

// ---------- 场景 2：用户已经手动滚走，就不该拽回去 ----------
{
  const { dom, w, d, calls, rendered } = await boot();
  if (rendered) {
    w.dispatchEvent(new w.Event('wheel'));           // 用户滚了一下
    fire(w, d.getElementById('img-111'), 'load');
    await sleep(250);
    check('S2 用户滚走后不拽回去', calls.length === 1, 'scrollTo 调用数=' + calls.length);
  } else {
    check('S2 回答渲染出来了', false, '首屏一直没出现');
  }
  dom.window.close();
}

// ---------- 场景 3：目标下方的图不该触发校正 ----------
{
  const { dom, w, d, calls, rendered } = await boot();
  if (rendered) {
    fire(w, d.getElementById('img-333'), 'load');   // 目标下方的图
    await sleep(250);
    check('S3 目标下方的图不触发校正', calls.length === 1, 'scrollTo 调用数=' + calls.length);

    // 目标自己内部的图也不该算「上方」
    fire(w, d.getElementById('img-' + TARGET), 'load');
    await sleep(250);
    check('S3 目标自身内部的图不触发校正', calls.length === 1, 'scrollTo 调用数=' + calls.length);
  } else {
    check('S3 回答渲染出来了', false, '首屏一直没出现');
  }
  dom.window.close();
}

// ---------- 场景 4：非滚动键不算用户滚走 ----------
{
  const { dom, w, d, calls, rendered } = await boot();
  if (rendered) {
    const ev = new w.Event('keydown');
    Object.defineProperty(ev, 'key', { value: 'a' });   // 普通按键，不是滚动键
    w.dispatchEvent(ev);
    fire(w, d.getElementById('img-111'), 'load');
    await sleep(250);
    check('S4 普通按键不算滚走，仍会校正', calls.length === 2, 'scrollTo 调用数=' + calls.length);
  } else {
    check('S4 回答渲染出来了', false, '首屏一直没出现');
  }
  dom.window.close();
}

console.log(results.map((r) => r[0] + '  ' + r[1] + (r[2] ? '   [' + r[2] + ']' : '')).join('\n'));
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log('FAILED=' + failed);
process.exit(failed ? 1 : 0);
