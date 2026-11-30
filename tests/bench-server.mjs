// 本地桩服务：模拟知乎问题页的网络时序，用来离线量化脚本的启动开销。
//   /question/<qid>        HTML 外壳（慢 TTFB，模拟真实导航）
//   /api/v4/questions/...  回答列表（含正文 HTML，可调延迟/条数）
//   /question/<qid>/log    2014 旧版外壳（可调延迟/失败）
//   /static/revved/-/css/  z.css（可调延迟/失败/大小）
//
// 用法：node archive/bench-server.mjs [--port=8788] [--answers=N] [--ans-delay=MS]
//                                   [--log-delay=MS] [--css-delay=MS] [--css-kb=KB] [--css-fail] [--log-fail]
import http from 'node:http';

const arg = (n, d) => {
  const hit = process.argv.find((a) => a.startsWith('--' + n + '='));
  return hit ? hit.slice(n.length + 3) : d;
};
const PORT = Number(arg('port', 8788));
export const CFG = {
  answers: Number(arg('answers', 20)),
  ansDelay: Number(arg('ans-delay', 260)),
  logDelay: Number(arg('log-delay', 650)),
  cssDelay: Number(arg('css-delay', 30)),
  cssKb: Number(arg('css-kb', 290)),
  bodyKb: Number(arg('body-kb', 3)),
  cssFail: process.argv.includes('--css-fail'),
  logFail: process.argv.includes('--log-fail')
};

// 仿知乎回答正文：若干段落 + 1~3 张图；bodyKb 控制单条回答正文大小
function body(i) {
  let h = '';
  const PARAS = Math.max(2, Math.round((CFG.bodyKb * 1024) / 340));
  for (let p = 0; p < PARAS; p++) {
    h += '<p>' + ('第' + i + '条回答的第' + p + '段。这段文字只是为了把首屏撑出真实长度，' +
      '让排版开销接近线上：中文回答通常段落多、内联链接多、偶尔夹图片和公式。').repeat(1) + '</p>';
    if (p === 1) {
      h += '<figure><img src="https://pic1.zhimg.com/v2-bench-' + i + '-a.jpg" data-original="https://pic1.zhimg.com/v2-bench-' + i + '-b.jpg" ' +
        'data-rawwidth="1200" data-rawheight="800" class="origin_image zh-lightbox-thumb lazy" width="1200" data-original-src="//pic1.zhimg.com/v2-bench-' + i + '-a.jpg"></figure>';
    }
    if (p === 3) {
      h += '<p><a href="https://www.zhihu.com/question/' + (9000 + i) + '" class="internal">相关链接</a> ' +
        '<img src="https://pic2.zhimg.com/v2-emoji-' + i + '.png" class="ztext-emoji" data-rawwidth="20" data-rawheight="20"></p>';
      h += '<p><noscript><img src="https://picx.zhimg.com/v2-bench-' + i + '-n.jpg" data-rawwidth="800" data-rawheight="600"></noscript></p>';
    }
  }
  return h;
}

function answersJSON(offset, limit) {
  const data = [];
  for (let i = offset; i < Math.min(offset + limit, CFG.answers); i++) {
    data.push({
      id: String(100000 + i),
      voteup_count: 5000 - i * 37,
      updated_time: 1700000000 - i * 3600,
      comment_count: i % 3 === 0 ? 12 : 0,
      author: {
        name: '作者' + i,
        headline: '一句话简介 ' + i,
        avatar_url: 'https://pic1.zhimg.com/v2-avatar-' + i + '_xs.jpg',
        url_token: 'people' + i
      },
      question: { title: '用于基准测试的问题标题：如何评价一个问题' },
      content: body(i)
    });
  }
  return {
    paging: { totals: CFG.answers, is_end: offset + limit >= CFG.answers },
    data
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HEAD = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' };
const JSONH = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };

function cssText() {
  const unit = '.au::before,.ag::after{content:"";display:table;clear:both}.fa{float:left}.fr{float:right}' +
    '.mu{max-width:960px;margin:0 auto}.pu{padding:18px 0 14px}.bc1{border-color:#eaecef}.vz{color:#646464}';
  let s = '';
  while (s.length < CFG.cssKb * 1024) s += unit;
  return s;
}
const CSS = cssText();

const shellTop = '<div class="zu-top" data-za-module="TopNavBar"><div class="zg-wrap"><div class="top-nav">' +
  '<a class="home-logo">知乎</a><a>首页</a><a>话题</a><a>发现</a></div>' +
  '<form class="zu-top-search"><input placeholder="搜索你感兴趣的内容…"></form>' +
  '<div class="zu-top-nav"><a class="zu-top-nav-link">消息</a><a class="zu-top-nav-link">提问</a></div>' +
  '</div></div>';
const footer = '<div id="zh-footer" class="footer"><div class="content zg-wrap" style="width:990px">© 2026 知乎</div></div>';

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1:' + PORT);
  const p = u.pathname;
  if (p.startsWith('/api/v4/questions/') && p.endsWith('/answers')) {
    await sleep(CFG.ansDelay);
    const offset = Number(u.searchParams.get('offset') || 0);
    const limit = Number(u.searchParams.get('limit') || 20);
    res.writeHead(200, JSONH);
    return res.end(JSON.stringify(answersJSON(offset, limit)));
  }
  if (/^\/question\/\d+\/log$/.test(p)) {
    await sleep(CFG.logDelay);
    if (CFG.logFail) { res.writeHead(500, HEAD); return res.end('fail'); }
    res.writeHead(200, HEAD);
    return res.end('<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">' +
      '<title>问题日志 - 知乎</title>' +
      '<link rel="stylesheet" href="https://static.zhihu.com/static/revved/-/css/z.030a2a98.css">' +
      '</head><body class="zhi">' + shellTop + '<div class="zg-wrap zu-main"><div class="zu-main-content">问题日志</div></div>' + footer + '</body></html>');
  }
  if (p.startsWith('/static/revved/-/css/')) {
    await sleep(CFG.cssDelay);
    if (CFG.cssFail) {
      res.writeHead(404, HEAD); return res.end('<html><body>404</body></html>');
    }
    res.writeHead(200, { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(CSS);
  }
  // 裸路径不带参数：让探针能拿到基准配置
  if (p === '/__cfg') {
    res.writeHead(200, JSONH); return res.end(JSON.stringify(CFG));
  }
  if (/^\/question\/\d+/.test(p) || p === '/' || p === '/index') {
    // 原站外壳：故意慢一点，模拟真实 TTFB；正常情况下会被 document-start 立刻掐断
    await sleep(300);
    res.writeHead(200, HEAD);
    return res.end('<!DOCTYPE html><html><head><title>知乎</title></head><body>REAL SITE BODY</body></html>');
  }
  res.writeHead(404, HEAD); res.end('not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('bench server on ' + server.address().port + ' ' + JSON.stringify(CFG));
});
