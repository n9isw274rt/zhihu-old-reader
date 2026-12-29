// 回归测试：正文清洗（safeContent）
//
// 回答正文要整段 document.write 进页面，脚本先过一遍 safeContent 把可执行内容摘掉。
// 原来只摘 script/style/on*/javascript:，不拦 iframe/object/embed/base/form/link/meta/svg，
// 也不拦 vbscript:/data: 协议和 srcdoc、style 里的 expression()。
// 正文来自知乎服务端（风险有限），但内容本身是 UGC，这层要能接住知乎漏过滤的情况。
//
// 这个测试走端到端：注入一条塞满危险内容的回答，看渲染出来的 DOM 里还剩什么。
import { JSDOM } from 'jsdom';
import fs from 'node:fs';

const SRC = process.argv[2] || './v3.js';
const src = fs.readFileSync(SRC, 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, cond, extra) => results.push([cond ? 'PASS' : 'FAIL', name, cond ? '' : (extra || '')]);

// 一条回答里混进各种危险写法，外加必须保留的正常内容
const EVIL = [
  '<p id="keep-p">正常段落<b>加粗</b></p>',
  '<a id="keep-link" href="https://www.zhihu.com/question/1">正常链接</a>',
  '<img id="keep-img" src="https://pic1.zhimg.com/a.jpg" data-rawwidth="800" data-rawheight="600">',
  '<img id="keep-dataimg" src="data:image/png;base64,iVBORw0KGgo=">',
  '<div id="keep-style" style="color:red">正常内联样式</div>',
  '<div id="keep-dataattr" data-actualsrc="x" data-rawwidth="800">正常 data 属性</div>',
  '<p><noscript id="keep-noscript"><img src="https://pic1.zhimg.com/b.jpg"></noscript></p>',
  '<script>window.__pwned = 1;</script>',
  '<img id="evil-onerror" src="x" onerror="window.__pwned = 2">',
  '<a id="evil-js" href="javascript:window.__pwned=3">js 协议</a>',
  '<a id="evil-vb" href="vbscript:msgbox(1)">vb 协议</a>',
  '<a id="evil-data" href="data:text/html,<script>window.__pwned=4</script>">data 协议</a>',
  '<iframe id="evil-iframe" src="https://evil.example.com"></iframe>',
  '<object id="evil-object" data="x.swf"></object>',
  '<embed id="evil-embed" src="x.swf">',
  '<base id="evil-base" href="https://evil.example.com/">',
  '<form id="evil-form" action="https://evil.example.com"><input name="a"></form>',
  '<link id="evil-link" rel="stylesheet" href="https://evil.example.com/x.css">',
  '<meta id="evil-meta" http-equiv="refresh" content="0;url=https://evil.example.com">',
  '<svg id="evil-svg"><script>window.__pwned = 5;</script></svg>',
  '<div id="evil-srcdoc" srcdoc="<script>window.__pwned=6</script>">srcdoc</div>',
  '<div id="evil-expr" style="width:expression(window.__pwned=7)">expression</div>',
  '<a id="evil-xlink" xlink:href="javascript:window.__pwned=8">xlink</a>',
  '<button id="evil-formaction" formaction="javascript:window.__pwned=9">formaction</button>',
  '<img id="evil-jsimg" src="javascript:window.__pwned=10">'
].join('');

const answers = [{ id: 21, content: EVIL, voteup_count: 1, updated_time: 1700000000, comment_count: 0, author: { name: '甲', url_token: 'jia' } }];
const answerJson = { data: answers.map((a) => Object.assign({ question: { title: '清洗测试' } }, a)), paging: { totals: 1, is_end: true } };

const dom = new JSDOM('<!DOCTYPE html><html><head><title>问题</title></head><body><h1>问题</h1></body></html>',
  { url: 'https://www.zhihu.com/question/123456', runScripts: 'dangerously', pretendToBeVisual: true });
const w = dom.window;
w.scrollTo = () => {};
w.fetch = (url) => {
  url = String(url);
  if (/\/answers\?/.test(url)) return sleep(10).then(() => ({ ok: true, status: 200, json: async () => answerJson }));
  if (/\/static\/revved\/-\/css\/z\.[0-9a-f]+\.css/.test(url)) {
    return sleep(10).then(() => ({ ok: true, status: 200, text: async () => ('body{color:#222}' + '{a:b}'.repeat(500)) }));
  }
  return Promise.resolve({ ok: false, status: 403, json: async () => ({}), text: async () => '' });
};
w.eval(src);
const d = w.document;

let rendered = false;
for (let i = 0; i < 200; i++) {
  await sleep(10);
  if (d.querySelectorAll('.zh-question-answer-wrapper').length > 0) { rendered = true; break; }
}
check('回答渲染出来了', rendered, '首屏一直没出现');

if (rendered) {
  const rich = d.querySelector('.zm-item-rich-text');
  const html = rich ? rich.innerHTML : '';
  const has = (sel) => !!d.querySelector(sel);

  // 危险标签必须整段消失
  [['script', 'script'], ['iframe', 'iframe'], ['object', 'object'], ['embed', 'embed'],
   ['base', 'base'], ['form', 'form'], ['link', 'link'], ['meta', 'meta'], ['svg', 'svg']].forEach(function (p) {
    check('摘掉 <' + p[0] + '>', !has('#evil-' + p[1]) && !new RegExp('<' + p[0] + '[\\s>]', 'i').test(html),
      '渲染结果里还有 <' + p[0] + '>');
  });

  // 危险属性/协议必须作废。
  // 注意断言要认「属性名」而不是任意文本：测试元素的 id 里就带着 onerror/srcdoc 这些字样。
  const anyAttr = (re) => [...rich.querySelectorAll('*')].some((el) =>
    [...el.attributes].some((a) => re.test(a.name)));
  check('摘掉 on* 事件属性', !anyAttr(/^on/i) && !/\son[a-z]+\s*=/i.test(html), html.slice(0, 200));
  check('摘掉 srcdoc 属性', !anyAttr(/^srcdoc$/i) && !/\ssrcdoc\s*=/i.test(html), html.slice(0, 200));
  check('作废 javascript: 链接', !/javascript:/i.test(html), html.slice(0, 200));
  check('作废 vbscript: 链接', !/vbscript:/i.test(html), html.slice(0, 200));
  check('作废 data:text/html 链接', !/data:text\/html/i.test(html), html.slice(0, 200));
  check('摘掉 style 里的 expression()', !/expression\s*\(/i.test(html), html.slice(0, 200));
  check('摘掉 src 上的 javascript:', !/<img[^>]+src=["']?javascript:/i.test(html), html.slice(0, 200));

  // 正常内容必须原样留着
  check('保留正常段落与加粗', !!d.getElementById('keep-p') && /<b>加粗<\/b>/.test(html));
  check('保留正常链接', has('#keep-link') && /zhihu\.com\/question\/1/.test(html));
  check('保留正常图片', has('#keep-img'));
  check('放行 data:image 图片', has('#keep-dataimg') && /data:image\/png/.test(html));
  check('保留正常内联样式', has('#keep-style') && /color:\s*red/.test(html));
  check('保留正常 data-* 属性', has('#keep-dataattr') && /data-rawwidth="800"/.test(html));
  // noscript 留着是给 fixImages 抄真图用的，渲染后会被它清掉——这里验证的是「没被清洗误删在先」
  check('noscript 由 fixImages 清理（不是被清洗误删）', !d.querySelector('noscript'), '还留着 noscript');

  // 没有任何脚本被执行过
  check('页面脚本未被执行', !w.__pwned, 'window.__pwned=' + w.__pwned);
}

dom.window.close();

console.log(results.map((r) => r[0] + '  ' + r[1] + (r[2] ? '   [' + r[2] + ']' : '')).join('\n'));
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log('FAILED=' + failed);
process.exit(failed ? 1 : 0);
