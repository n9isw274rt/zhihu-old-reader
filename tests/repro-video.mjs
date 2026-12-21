// 回归测试：视频卡片 → play_info 接口 → 原生 <video> 播放
// 背景：旧的 iframe 方案 https://video.zhihu.com/video/<id> 现在只加载播放器脚本、整块黑屏，
// 没有任何播放请求。知乎网页已改成 POST /api/v4/video/play_info?r=<videoId><answerId>，
// 从 video_play.playlist.mp4[] 取直链，用 <video> 播放。
import { JSDOM } from 'jsdom';
import fs from 'node:fs';

const SRC = process.argv[2] || './v3.js';
const src = fs.readFileSync(SRC, 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, cond, extra) => results.push([cond ? 'PASS' : 'FAIL', name, cond ? '' : (extra || '')]);

const VID = '2115945848748109848';
const AID = '2115949037308400496';
const POSTER = 'https://picx.zhimg.com/v2-fe466551b78c65d8d25de5b76d8ab411.jpg?source=382ee89a';

const videoAnchor =
  '<a class="video-box" href="https://link.zhihu.com/?target=https%3A//www.zhihu.com/video/' + VID + '"' +
  ' target="_blank" data-video-id="" data-video-playable="true" data-name=""' +
  ' data-poster="' + POSTER + '" data-lens-id="' + VID + '">' +
  '<img class="thumbnail" src="' + POSTER + '"/>' +
  '<span class="content"><span class="title"></span><span class="url"><span class="z-ico-video"></span>' +
  'https://www.zhihu.com/video/' + VID + '</span></span></a>';

const answer = {
  id: AID,
  content: '<p>以下是成品。</p>' + videoAnchor + '<p>作为对比，这是另一段。</p>',
  voteup_count: 10,
  updated_time: 1700000000,
  comment_count: 0,
  author: { name: '甲', url_token: 'jia' },
  question: { title: '视频回归测试' },
};

// 故意打乱顺序：H.265 与 H.264 都有，检验优先选 H.264 + 最高清晰度。
const playInfo = {
  video_play: {
    id: VID,
    playlist: {
      mp4: [
        { codec: 'H265', quality: 'FHD', url: ['https://vdn3.vzuu.com/hevc/FHD/x.mp4'] },
        { codec: 'H264', quality: 'HD', url: ['https://vdn3.vzuu.com/HD/x.mp4'] },
        { codec: 'H264', quality: 'FHD', url: ['https://vdn3.vzuu.com/FHD/x.mp4'] },
        { codec: 'H264', quality: 'SD', url: ['https://vdn3.vzuu.com/SD/x.mp4'] },
        { codec: 'H265', quality: 'HD', url: ['https://vdn3.vzuu.com/hevc/HD/x.mp4'] },
      ],
    },
  },
};

function makeFetch(state) {
  return (url, opts) => {
    url = String(url);
    state.calls.push({ url, opts: opts || {} });
    if (/\/answers\?/.test(url) && /comment_count/.test(decodeURIComponent(url))) {
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ data: [{ id: AID, comment_count: 0 }] }) });
    }
    if (/\/answers\?/.test(url)) {
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ data: [answer], paging: { totals: 1, is_end: true } }) });
    }
    if (/\/api\/v4\/video\/play_info/.test(url)) {
      state.videoHits++;
      if (state.videoFail) return Promise.resolve({ ok: false, status: 403, json: async () => ({}) });
      return Promise.resolve({ ok: true, status: 200, json: async () => playInfo });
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

async function setup() {
  const state = { calls: [], videoHits: 0, videoFail: false };
  const dom = new JSDOM('<!DOCTYPE html><html><head><title>问题</title></head><body><h1>问题</h1></body></html>',
    { url: 'https://www.zhihu.com/question/123456', runScripts: 'dangerously', pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = () => {};
  // jsdom 不实现媒体播放：桩掉 play/load，避免 "Not implemented" 噪音，同时记录播放调用。
  w.HTMLMediaElement.prototype.play = function () { this.dataset.zhPlayed = '1'; return Promise.resolve(); };
  w.HTMLMediaElement.prototype.pause = function () {};
  w.HTMLMediaElement.prototype.load = function () {};
  w.fetch = makeFetch(state);
  w.eval(src);
  const d = w.document;
  const ready = await waitUntil(() => d.querySelectorAll('.zh-question-answer-wrapper').length === 1, 4000);
  return { dom, w, d, state, ready };
}

/* ---------- 1. 正常播放 + 选源 + 关闭 ---------- */
{
  const { dom, w, d, state, ready } = await setup();
  check('回答已渲染', ready);
  if (ready) {
    const card = d.querySelector('.zh-video-card');
    check('video-box 链接被识别为视频卡片', !!card, 'no .zh-video-card');
    check('卡片带 data-vid', !!card && card.getAttribute('data-vid') === VID, card && card.getAttribute('data-vid'));
    check('卡片文案被替换为「播放视频」', !!card && card.textContent.trim() === '播放视频', card && card.textContent.trim());

    if (card) {
      card.click();
      const opened = await waitUntil(() => {
        const v = d.querySelector('.zh-video-overlay video.zh-video-el');
        return !!v && (!!v.getAttribute('src') || /视频加载失败/.test((d.querySelector('.zh-video-status') || {}).textContent || ''));
      }, 3000);
      check('点击卡片打开弹层并创建 <video>', opened);
      if (opened) {
        const overlay = d.querySelector('.zh-video-overlay');
        const v = overlay.querySelector('video.zh-video-el');
        const call = state.calls.find((c) => /\/api\/v4\/video\/play_info/.test(c.url));
        check('请求了 play_info 接口', !!call, state.calls.map((c) => c.url).join('\n'));
        if (call) {
          check('play_info 是 POST', call.opts.method === 'POST', call.opts.method);
          check('r 参数为 videoId+answerId', call.url.includes('r=' + VID + AID), call.url);
          let body = null;
          try { body = JSON.parse(call.opts.body); } catch (e) {}
          check('POST body 字段正确', !!body && body.content_id === AID && body.content_type_str === 'answer' &&
            body.video_id === VID && body.scene_code === 'answer_detail_web' && body.is_only_video === true,
            call.opts.body);
          check('带 content-type: application/json', !!call.opts.headers && /application\/json/i.test(call.opts.headers['content-type'] || ''),
            JSON.stringify(call.opts.headers));
        }
        check('弹层里不再用 iframe', !overlay.querySelector('iframe'));
        check('优先选 H.264 最高清晰度 FHD', v.getAttribute('src') === 'https://vdn3.vzuu.com/FHD/x.mp4', v.getAttribute('src'));
        check('video 有 controls / playsinline', v.hasAttribute('controls') && v.hasAttribute('playsinline'));
        check('poster 来自卡片的 data-poster', v.getAttribute('poster') === POSTER, v.getAttribute('poster'));
        check('加载完成后隐藏状态提示', (overlay.querySelector('.zh-video-status') || {}).style.display === 'none');
        check('调用了 play()', v.dataset.zhPlayed === '1');

        // 选源失败回退：第一个 URL 报错后切到下一个候选。
        v.dispatchEvent(new w.Event('error'));
        check('播放出错时回退到下一个候选（H.264 HD）', v.getAttribute('src') === 'https://vdn3.vzuu.com/HD/x.mp4', v.getAttribute('src'));

        overlay.querySelector('.zh-video-close').click();
        check('关闭按钮移除弹层', !d.querySelector('.zh-video-overlay'));
      }
    }

    /* ---------- 2. 接口失败提示 ---------- */
    state.videoFail = true;
    const card2 = d.querySelector('.zh-video-card');
    if (card2) {
      card2.click();
      const failedShown = await waitUntil(() => {
        const st = d.querySelector('.zh-video-status');
        return !!st && st.style.display === 'block' && /视频加载失败/.test(st.textContent);
      }, 3000);
      check('接口失败时显示可读的错误提示', failedShown, (d.querySelector('.zh-video-status') || {}).textContent || 'no status');
      check('403 提示要求登录', /登录/.test((d.querySelector('.zh-video-status') || {}).textContent || ''),
        (d.querySelector('.zh-video-status') || {}).textContent || '');
      check('失败时弹层仍可关闭', !!d.querySelector('.zh-video-close'));
      const closeBtn = d.querySelector('.zh-video-close');
      if (closeBtn) closeBtn.click();
      check('失败后关闭弹层正常', !d.querySelector('.zh-video-overlay'));
    }
  }
  dom.window.close();
}

console.log(results.map((r) => r[0] + '  ' + r[1] + (r[2] ? '   [' + r[2] + ']' : '')).join('\n'));
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log('FAILED=' + failed);
process.exit(failed ? 1 : 0);
