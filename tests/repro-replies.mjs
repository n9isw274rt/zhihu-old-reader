// 回归测试：楼中楼回复加载
// 背景：旧的 /api/v4/comments/<cid>/child_comments 现在会返回 data:[]（counts/totals 仍 >0），
// 页面只剩「展开更多回复（还有 N 条）」。知乎网页已改用 comment_v5 + paging.next 游标分页。
// 这里用 jsdom 桩接口验证：走 v5 接口、游标翻页、作者/回复对象结构、去重、空页保护。
import { JSDOM } from 'jsdom';
import fs from 'node:fs';

const SRC = process.argv[2] || './v3.js';
const src = fs.readFileSync(SRC, 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, cond, extra) => results.push([cond ? 'PASS' : 'FAIL', name, cond ? '' : (extra || '')]);

const answer = {
  id: 11,
  content: '<p>回答正文</p>',
  voteup_count: 8,
  updated_time: 1700000000,
  comment_count: 2,
  author: { name: '甲', url_token: 'jia' },
  question: { title: '楼中楼回归测试' },
};

const rootComments = {
  data: [
    {
      id: 9001, content: '<p>根评论一</p>', created_time: 1700000000, vote_count: 5, child_comment_count: 3,
      address_text: '广东',
      author: { member: { name: '乙', url_token: 'yi', avatar_url: 'https://pic1.zhimg.com/b.jpg' } },
    },
    {
      id: 9002, content: '<p>根评论二</p>', created_time: 1700000100, vote_count: 1, child_comment_count: 0,
      author: { member: { name: '丙', url_token: 'bing' } },
    },
  ],
  // 旧接口的 totals/is_end 本来就不可信；这里故意写错，确保脚本不依赖它。
  paging: { totals: 1, is_end: true },
};

const kid = (id, name, token, extra) => Object.assign({
  id: String(id), content: '<p>回复 ' + id + '</p>', created_time: 1700000200, like_count: 0,
  author: { name, url_token: token, avatar_url: 'https://pic1.zhimg.com/' + token + '.jpg' },
  child_comment_count: 0,
}, extra);

const childPage1 = {
  counts: { total_counts: 3 },
  data: [
    kid(9101, '丁', 'ding', { like_count: 4, comment_tag: [{ type: 'ip_info', text: '湖北' }] }),
    kid(9102, '戊', 'wu', {
      content: '<p>第一段<br>第二行</p>',
      comment_tag: [{ type: 'ip_info', text: '四川' }],
      reply_comment_id: '9101', reply_root_comment_id: '9001', reply_to_author: { name: '丁', url_token: 'ding' },
    }),
  ],
  paging: { is_end: false, next: 'https://www.zhihu.com/api/v4/comment_v5/comment/9001/child_comment?limit=20&offset=CURSOR_1&order_by=ts' },
};
const childPage2 = {
  counts: { total_counts: 3 },
  data: [kid(9103, '己', 'ji', {
    content: '纯文本回复',
    comment_tag: [{ type: 'other', text: '无关标签' }],
    reply_comment_id: '9102', reply_root_comment_id: '9001', reply_to_author: { name: '戊', url_token: 'wu' },
  })],
  paging: { is_end: true, next: 'https://www.zhihu.com/api/v4/comment_v5/comment/9001/child_comment?limit=20&offset=CURSOR_2&order_by=ts' },
};

function makeFetch(state) {
  return (url) => {
    url = String(url);
    state.urls.push(url);
    if (/\/answers\?/.test(url) && /comment_count/.test(decodeURIComponent(url))) {
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ data: [{ id: 11, comment_count: 2 }] }) });
    }
    if (/\/answers\?/.test(url)) {
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ data: [answer], paging: { totals: 1, is_end: true } }) });
    }
    if (/\/log$/.test(url)) {
      return Promise.resolve({ ok: true, status: 200, text: async () => '<html><body></body></html>' });
    }
    if (/\/root_comments/.test(url)) {
      return Promise.resolve({ ok: true, status: 200, json: async () => rootComments });
    }
    if (/\/api\/v4\/comment_v5\/comment\/9001\/child_comment/.test(url)) {
      state.childHits++;
      if (state.emptyFirst && state.childHits === 1) {
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ data: [], counts: { total_counts: 3 }, paging: { totals: 3, is_end: true } }) });
      }
      if (/CURSOR_1/.test(url)) return Promise.resolve({ ok: true, status: 200, json: async () => childPage2 });
      return Promise.resolve({ ok: true, status: 200, json: async () => childPage1 });
    }
    // 旧楼中楼接口：修复后不应该再被请求到。
    if (/\/api\/v4\/comments\/9001\/child_comments/.test(url)) {
      state.oldChildHits++;
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ data: [], paging: { totals: 3, is_end: true } }) });
    }
    return Promise.resolve({ ok: false, status: 403, json: async () => ({}), text: async () => '' });
  };
}

async function waitUntil(fn, timeout = 3000, interval = 10) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (fn()) return true;
    await sleep(interval);
  }
  return false;
}

async function run(emptyFirst) {
  const tag = emptyFirst ? '[empty-first]' : '[ok]';
  const state = { urls: [], childHits: 0, oldChildHits: 0, emptyFirst };
  const dom = new JSDOM('<!DOCTYPE html><html><head><title>问题</title></head><body><h1>问题</h1></body></html>',
    { url: 'https://www.zhihu.com/question/123456', runScripts: 'dangerously', pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = () => {};
  w.fetch = makeFetch(state);
  w.eval(src);
  const d = w.document;

  const answersReady = await waitUntil(() => d.querySelectorAll('.zh-question-answer-wrapper').length === 1, 4000);
  check(`${tag} 回答已渲染`, answersReady);
  if (!answersReady) { dom.window.close(); return; }

  d.querySelector('.toggle-comment').click();
  const rootsReady = await waitUntil(() => d.querySelectorAll('.zm-comment-box .zm-item-comment').length >= 2, 3000);
  check(`${tag} 根评论已渲染`, rootsReady);
  if (!rootsReady) { dom.window.close(); return; }

  const expand = d.querySelector('.zm-comment-box .comment-expand');
  check(`${tag} 有「展开 3 条回复」入口`, !!expand && /展开 3 条回复/.test(expand.textContent), expand && expand.textContent);
  if (!expand) { dom.window.close(); return; }

  expand.click();
  if (emptyFirst) {
    const failedShown = await waitUntil(() => /加载失败/.test(expand.textContent), 3000);
    check(`${tag} 空页显示加载失败而不是「还有 N 条」`,
      failedShown && !/还有/.test(expand.textContent), expand.textContent);
    check(`${tag} 空页后重试入口仍在`, !!expand.parentNode && expand.getAttribute('data-loading') === '', expand.getAttribute('data-loading'));
    expand.click();
    const retried = await waitUntil(() => d.querySelectorAll('.zm-item-comment-reply').length >= 2, 3000);
    check(`${tag} 再点一次重试成功`, retried, 'childHits=' + state.childHits);
    if (!retried) { dom.window.close(); return; }
  }
  const firstPage = emptyFirst
    ? d.querySelectorAll('.zm-comment-box .zm-item-comment-reply').length >= 2
    : await waitUntil(() => d.querySelectorAll('.zm-comment-box .zm-item-comment-reply').length >= 2, 3000);
  check(`${tag} 第一页回复出现`, firstPage, String(d.querySelectorAll('.zm-item-comment-reply').length));
  if (!firstPage) { dom.window.close(); return; }

  check(`${tag} 用 comment_v5 接口`, state.childHits > 0, 'childHits=' + state.childHits);
  check(`${tag} 不再请求旧 child_comments 接口`, state.oldChildHits === 0, 'oldChildHits=' + state.oldChildHits);
  check(`${tag} 请求带 order_by=ts`, state.urls.some((u) => /comment_v5.*child_comment.*order_by=ts/.test(u)),
    state.urls.filter((u) => /child_comment/.test(u)).join('\n'));

  const replies = [...d.querySelectorAll('.zm-comment-box .zm-item-comment-reply')];
  const roots = [...d.querySelectorAll('.zm-comment-box > .zm-item-comment:not(.zm-item-comment-reply)')];
  check(`${tag} 回复作者取自 v5 顶层 author`, replies.map((e) => e.querySelector('.author-link').textContent).join(',') === '丁,戊',
    replies.map((e) => e.querySelector('.author-link').textContent).join(','));
  check(`${tag} 楼中楼显示「回复 @丁」`, /回复\s*@丁/.test(replies[1].textContent), replies[1].textContent.slice(0, 80));
  check(`${tag} like_count 显示为赞数`, /4 赞/.test(replies[0].textContent), replies[0].textContent.slice(0, 100));
  check(`${tag} 回复行不再挂嵌套展开`, replies.every((e) => !e.querySelector('.comment-expand')));

  // 换行：<p> 正文时，回复前缀必须落在段落内部，不能单独占一行；<br> 本身要保留。
  check(`${tag} 楼中楼 <p> 正文的前缀与首段同行`,
    !!replies[1].querySelector('.zm-comment-content > p > .reply-prefix') &&
    replies[1].querySelector('.zm-comment-content > p').textContent.startsWith('回复 @丁'),
    replies[1].querySelector('.zm-comment-content').innerHTML.slice(0, 200));
  check(`${tag} 楼中楼 <p> 内的 <br> 换行保留`,
    !!replies[1].querySelector('.zm-comment-content p br') &&
    /第一段\s*\n?\s*第二行/.test(replies[1].querySelector('.zm-comment-content').textContent),
    replies[1].querySelector('.zm-comment-content').innerHTML.slice(0, 200));

  // IP 归属地：根评论走 address_text，楼中楼走 comment_tag[].ip_info。
  check(`${tag} 根评论展示 IP 属地（address_text）`,
    roots[0].querySelector('.zh-comment-ip') && /IP属地：广东/.test(roots[0].querySelector('.zh-comment-ip').textContent),
    roots[0].querySelector('.zm-comment-hd').textContent);
  check(`${tag} 无归属地的根评论不显示空占位`, !roots[1].querySelector('.zh-comment-ip'), roots[1].querySelector('.zm-comment-hd').innerHTML);
  check(`${tag} 楼中楼展示 comment_tag 的 ip_info`,
    replies[0].querySelector('.zh-comment-ip') && /IP属地：湖北/.test(replies[0].querySelector('.zh-comment-ip').textContent),
    replies[0].querySelector('.zm-comment-hd').textContent);
  check(`${tag} 楼中楼第二条回复展示自己的属地`,
    replies[1].querySelector('.zh-comment-ip') && /IP属地：四川/.test(replies[1].querySelector('.zh-comment-ip').textContent),
    replies[1].querySelector('.zm-comment-hd').textContent);
  check(`${tag} 非 ip_info 的 comment_tag 不显示`, !/无关标签/.test(replies[0].textContent + replies[1].textContent));

  check(`${tag} 第一页后提示还剩 1 条`, /展开更多回复（还有 1 条）/.test(expand.textContent), expand.textContent);
  check(`${tag} data-next 保存游标地址`, /offset=CURSOR_1/.test(expand.getAttribute('data-next') || ''), expand.getAttribute('data-next') || '');

  expand.click();
  const secondPage = await waitUntil(() => d.querySelectorAll('.zm-comment-box .zm-item-comment-reply').length >= 3, 3000);
  check(`${tag} 第二页回复追加成功`, secondPage, String(d.querySelectorAll('.zm-item-comment-reply').length));
  check(`${tag} 跟随 paging.next 游标`, state.urls.some((u) => /offset=CURSOR_1/.test(u)),
    state.urls.filter((u) => /child_comment/.test(u)).join('\n'));
  check(`${tag} 回复不重复`, d.querySelectorAll('.zm-comment-box .zm-item-comment-reply').length === 3,
    String(d.querySelectorAll('.zm-comment-box .zm-item-comment-reply').length));
  check(`${tag} 回复按页追加在父评论之后`,
    [...d.querySelectorAll('.zm-comment-box .zm-item-comment')].map((e) => e.getAttribute('data-cid')).join(',') === '9001,9101,9102,9103,9002',
    [...d.querySelectorAll('.zm-comment-box .zm-item-comment')].map((e) => e.getAttribute('data-cid')).join(','));
  check(`${tag} 加载完移除展开入口`, !d.querySelector('.zm-comment-box .comment-expand'));

  const allReplies = [...d.querySelectorAll('.zm-comment-box .zm-item-comment-reply')];
  check(`${tag} 纯文本楼中楼：前缀与正文保持行内`,
    !!allReplies[2].querySelector('.zm-comment-content > .reply-prefix') && !allReplies[2].querySelector('.zm-comment-content > p'),
    allReplies[2].querySelector('.zm-comment-content').innerHTML.slice(0, 200));
  check(`${tag} 非 ip_info 标签与缺省归属地都不显示空占位`, !allReplies[2].querySelector('.zh-comment-ip'),
    allReplies[2].querySelector('.zm-comment-hd').innerHTML);

  dom.window.close();
}

await run(false);
await run(true);

console.log(results.map((r) => r[0] + '  ' + r[1] + (r[2] ? '   [' + r[2] + ']' : '')).join('\n'));
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log('FAILED=' + failed);
process.exit(failed ? 1 : 0);
