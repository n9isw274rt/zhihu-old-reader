/**
 * 发版前自检：把「只有发出去才会发现」的几类问题拦在本地。
 *
 * 背景：这几条都是实际踩过的坑——
 *   - 版本号已经发过还重新发：build.mjs 只校验「tag == @version」，重发同版本会校验通过，
 *     但产物 @version 没变，Tampermonkey 认为没有新版本，老用户收不到更新；
 *   - 新增的 tests/*.mjs 是 untracked，package.json 却已经引用它，git commit -am 漏掉 → CI 直接失败；
 *   - CHANGELOG 还挂在 Unreleased 没落到版本号；
 *   - @name / @namespace / @updateURL / @downloadURL 被改过 → 对老用户来说就是另一个脚本。
 *
 * 用法（仓库根目录）：
 *   node scripts/release-check.mjs                    # 检查 v3.js 里的 @version
 *   node scripts/release-check.mjs --version 3.1.4    # 显式指定（必须与 @version 一致）
 *   node scripts/release-check.mjs --suggest          # 只给版本号建议（看 CHANGELOG 段落），不做阻断检查
 *
 * 退出码：0 = 可以发版（可能带警告）；1 = 有阻断项。
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const arg = (n) => {
  const i = process.argv.indexOf('--' + n);
  return i > -1 ? process.argv[i + 1] : null;
};
const SUGGEST = process.argv.includes('--suggest');

const problems = [];
const warnings = [];
const passed = [];
const fail = (m) => problems.push(m);
const warn = (m) => warnings.push(m);
const good = (m) => passed.push(m);

function git(args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    return null;
  }
}
const lines = (s) => (s || '').split('\n').map((x) => x.trim()).filter(Boolean);

/** 点分数字逐段比较，返回负数/0/正数 */
function cmpVersion(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

// ---------- 0. 环境 ----------
if (git(['rev-parse', '--git-dir']) === null) {
  console.error('✗ 不是 git 仓库（或 git 不可用），无法自检。请在仓库根目录运行。');
  process.exit(1);
}
if (!fs.existsSync('v3.js')) {
  console.error('✗ 找不到 v3.js，请确认在仓库根目录运行。');
  process.exit(1);
}

// ---------- 1. 版本号 ----------
const src = fs.readFileSync('v3.js', 'utf8');
const headerAll = (key, text = src) =>
  [...text.matchAll(new RegExp('^// @' + key + '\\s+(.*)$', 'gm'))].map((m) => m[1].trim());
const header = (key, text = src) => headerAll(key, text)[0] || '';

const headerVersion = header('version');
const version = arg('version') || headerVersion;

if (!version) {
  fail('v3.js 里读不到 @version');
} else if (!/^\d+(\.\d+){0,3}$/.test(version)) {
  fail(`版本号格式不合法：${version}（应为 3.1.4 这种点分数字）`);
} else {
  good(`待发布版本 v${version}`);
  if (arg('version') && arg('version') !== headerVersion) {
    fail(`--version ${arg('version')} 与 v3.js 的 @version ${headerVersion} 不一致（CI 会直接失败）`);
  }
}

// ---------- 2. tag 是否已被占用 ----------
const localTags = lines(git(['tag', '-l'])).filter((t) => /^v\d+(\.\d+)*$/.test(t));
const tagVersions = localTags.map((t) => t.slice(1)).sort(cmpVersion);
const latest = tagVersions[tagVersions.length - 1] || '';

if (version) {
  const targetTag = 'v' + version;
  if (localTags.includes(targetTag)) {
    fail(`本地已存在 tag ${targetTag}：这个版本发过了，版本号必须往上加（Tampermonkey 不降级）`);
  } else {
    good(`本地没有 ${targetTag} 这个 tag`);
  }

  const remote = git(['ls-remote', '--tags', 'origin']);
  if (remote === null) {
    warn('拿不到远端 tag（没网 / 没配 origin / 认证失败），请手动确认这个版本没发过：git ls-remote --tags origin');
  } else {
    const remoteTags = lines(remote).map((l) => l.split(/\s+/)[1] || '').map((r) => r.replace('refs/tags/', ''));
    if (remoteTags.includes(targetTag)) {
      fail(`远端已存在 tag ${targetTag}：这个版本发过了（本地 tag 列表可能是陈旧的，先 git fetch --tags origin）`);
    } else {
      good(`远端没有 ${targetTag} 这个 tag`);
    }
  }

  if (latest && cmpVersion(version, latest) <= 0) {
    fail(`版本号 ${version} 不大于本地最新 tag v${latest}：版本号只能升`);
  } else if (latest) {
    good(`版本号大于本地最新 tag v${latest}`);
  }
}

// ---------- 3. CHANGELOG ----------
if (version && fs.existsSync('CHANGELOG.md')) {
  const cl = fs.readFileSync('CHANGELOG.md', 'utf8');
  const esc = version.replace(/\./g, '\\.');
  if (new RegExp('^## \\[' + esc + '\\]', 'm').test(cl)) {
    good(`CHANGELOG.md 已有 [${version}] 段`);
  } else {
    fail(`CHANGELOG.md 里没有 "## [${version}]" 段：发版前要把 Unreleased 的内容落到版本号`);
  }
  // Unreleased 下面还有内容 → 可能没搬干净
  const unreleased = /^## \[Unreleased\][ \t]*\n([\s\S]*?)(?=^## \[)/m.exec(cl);
  if (unreleased && unreleased[1].trim()) {
    warn('CHANGELOG.md 的 [Unreleased] 下面还有内容：确认是发版后新开的改动，而不是漏搬的');
  }
} else if (!fs.existsSync('CHANGELOG.md')) {
  fail('找不到 CHANGELOG.md');
}

// ---------- 4. 脚本引用的文件都已入库 ----------
if (fs.existsSync('package.json')) {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  const scriptsText = JSON.stringify(pkg.scripts || {});
  const refs = [...new Set(scriptsText.match(/(?:tests|scripts)\/[\w.-]+\.mjs/g) || [])];
  const tracked = new Set(lines(git(['ls-files'])));

  for (const r of refs) {
    if (!fs.existsSync(r)) {
      fail(`package.json 的 scripts 引用了不存在的文件：${r}`);
    } else if (!tracked.has(r)) {
      fail(`package.json 的 scripts 引用了未入库的文件：${r}\n    它是 untracked，git commit -am / git add -u 不会带上它 → CI 的 pnpm test 会直接失败`);
    }
  }
  if (refs.length && refs.every((r) => fs.existsSync(r) && tracked.has(r))) {
    good(`package.json 引用的 ${refs.length} 个脚本都已入库`);
  }

  const untracked = lines(git(['ls-files', '--others', '--exclude-standard']));
  for (const u of untracked) {
    if (/^(tests|scripts)\/.*\.mjs$/.test(u)) {
      warn(`有未入库的脚本：${u}（确认是故意不提交，还是漏了）`);
    }
  }
  if (untracked.length) {
    warn(`工作区有 ${untracked.length} 个未跟踪文件（发版本身不受影响，tag 打在 commit 上）`);
  }
}

// ---------- 5. 更新通道字段不能改 ----------
if (latest) {
  const old = git(['show', 'v' + latest + ':v3.js']);
  if (old === null) {
    warn(`读不到 v${latest}:v3.js，跳过 @name/@namespace/@updateURL/@downloadURL 的对比`);
  } else {
    let changed = 0;
    for (const key of ['name', 'namespace', 'updateURL', 'downloadURL']) {
      const o = header(key, old);
      const n = header(key);
      if (o && n && o !== n) {
        fail(`@${key} 与 v${latest} 不一致：改了它老用户就收不到更新\n    旧：${o}\n    新：${n}`);
        changed++;
      }
    }
    if (!changed) good(`@name / @namespace / @updateURL / @downloadURL 与 v${latest} 一致`);

    const oldMatch = headerAll('match', old).join('\n');
    const newMatch = headerAll('match').join('\n');
    if (oldMatch !== newMatch) {
      warn('@match 与 v' + latest + ' 不一致：确认这是有意扩大/缩小接管范围');
    }
  }
}

// ---------- 6. dist 不入库 ----------
const distTracked = lines(git(['ls-files', 'dist']));
if (distTracked.length) {
  fail(`dist/ 被纳入版本库（${distTracked.length} 个文件）：它应由 CI 构建并推到 dist-nav，不要入库`);
} else {
  good('dist/ 未入库（由 CI 构建发布）');
}

// ---------- 7. CHANGELOG 段落 vs 版本号升的位数 ----------
const KINDS = ['Added', 'Changed', 'Deprecated', 'Removed', 'Fixed', 'Security'];
const clText = fs.existsSync('CHANGELOG.md') ? fs.readFileSync('CHANGELOG.md', 'utf8') : '';

function changelogSection(ver) {
  if (!clText) return null;
  const esc = ver.replace(/\./g, '\\.');
  const hit = new RegExp('^## \\[' + esc + '\\][^\\n]*\\n([\\s\\S]*?)(?=^## \\[)', 'm').exec(clText);
  if (hit) return { label: '[' + ver + ']', body: hit[1] };
  const un = /^## \[Unreleased\][^\n]*\n([\s\S]*?)(?=^## \[)/m.exec(clText);
  return un ? { label: '[Unreleased]', body: un[1] } : null;
}
const sectionsOf = (body) => KINDS.filter((k) => new RegExp('^### ' + k + '\\s*$', 'm').test(body));

/** 从 from 到 to 变的是第几位：major / minor / patch / build / none */
function bumpLevel(from, to) {
  const a = from.split('.').map(Number);
  const b = to.split('.').map(Number);
  if (b.length > a.length && a.every((v, i) => b[i] === v)) return 'build';
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] || 0) !== (b[i] || 0)) return ['major', 'minor', 'patch', 'build'][i] || 'build';
  }
  return 'none';
}
function nextVersion(from, level) {
  const p = (from || '0.0.0').split('.').map(Number);
  while (p.length < 3) p.push(0);
  if (level === 'MAJOR') return [p[0] + 1, 0, 0].join('.');
  if (level === 'MINOR') return [p[0], p[1] + 1, 0].join('.');
  if (level === 'PATCH') return [p[0], p[1], p[2] + 1].join('.');
  return [p[0], p[1], p[2], (p[3] || 0) + 1].join('.');
}

/** 把某个 ### 小节拆成顶层条目 */
function bulletsOf(body, kind) {
  for (const part of body.split(/^### /m).slice(1)) {
    if (part.split('\n')[0].trim() !== kind) continue;
    return part.split('\n').slice(1).filter((l) => /^- /.test(l)).map((l) => l.replace(/^- /, '').trim());
  }
  return [];
}

// 开发侧条目：测试 / 文档 / CI / 开发脚本——用户看不见，不该撑高版本号。
// 只是启发式，所以建议里会把逐条判断打出来，让维护者能核。
const DEV_HINT = /tests\/|scripts\/|doc\/|\.github|AGENTS\.md|CONTRIBUTING\.md|CHANGELOG\.md|README\.md|release-check|release\.yml|eslint|jsdom|回归|断言|文档|自检|门禁|工作流/i;
const isDevSide = (b) => DEV_HINT.test(b);

const sec = version ? changelogSection(version) : null;
const kinds = sec ? sectionsOf(sec.body) : [];
const level = version && latest ? bumpLevel(latest, version) : 'unknown';

const addedAll = sec ? bulletsOf(sec.body, 'Added') : [];
const changedAll = sec ? bulletsOf(sec.body, 'Changed') : [];
const removedAll = sec ? bulletsOf(sec.body, 'Removed') : [];
const addedUser = addedAll.filter((b) => !isDevSide(b));
const changedUser = changedAll.filter((b) => !isDevSide(b));

const describe = (all, user) =>
  `${all.length} 条，其中 ${user.length} 条像用户可见、${all.length - user.length} 条像开发侧`;

if (SUGGEST) {
  const base = latest || '0.0.0';
  let rec = 'PATCH';
  let why = '没有用户可见的新增能力，也没有移除；其余是修复/加固与开发侧改动';
  if (removedAll.length) {
    rec = 'MAJOR';
    why = '有 Removed：对老用户是破坏性变化';
  } else if (addedUser.length) {
    rec = 'MINOR';
    why = 'Added 里有用户可见的新能力';
  }
  console.log('—— 版本号建议 ——');
  console.log(`  依据      CHANGELOG 的 ${sec ? sec.label : '（找不到对应段）'}（上一个 tag：v${base}）`);
  console.log(`  段落      ${kinds.length ? kinds.join(' / ') : '（没有 ### 小节）'}`);
  console.log('  逐条判断');
  console.log(`    Added    ${describe(addedAll, addedUser)}`);
  console.log(`    Changed  ${describe(changedAll, changedUser)}`);
  console.log(`    Removed  ${removedAll.length} 条`);
  console.log(`  规则建议  ${rec} → v${nextVersion(base, rec)}`);
  console.log(`  理由      ${why}`);
  if (addedUser.length) {
    console.log('  判为用户可见的 Added：');
    for (const b of addedUser) console.log(`    - ${b.slice(0, 80)}`);
  }
  if (changedUser.length) {
    console.log('  注意      Changed 里有像用户可见的条目：按规则要看它是「修 bug 导致的」（PATCH）');
    console.log('            还是「新增能力 / 不兼容」（MINOR / MAJOR）。逐条确认：');
    for (const b of changedUser) console.log(`    - ${b.slice(0, 80)}`);
  }
  console.log('  规则见 doc/release.md「该动第几位」。版本号是发布决策，最终由维护者定。');
  process.exit(0);
}

if (kinds.length && level !== 'unknown' && level !== 'none') {
  if (removedAll.length && level !== 'major') {
    warn('CHANGELOG 里有 Removed，但版本号没升 MAJOR：确认移除的东西对老用户不是破坏性变化');
  }
  if (addedUser.length && level === 'patch') {
    warn(`版本号只升了 PATCH（v${latest} → v${version}），但 Added 里有 ${addedUser.length} 条像用户可见的新能力，`
      + '按 doc/release.md「该动第几位」应升 MINOR：\n    ' + addedUser.map((b) => '- ' + b.slice(0, 70)).join('\n    '));
  }
  if (changedUser.length && level === 'patch') {
    warn(`Changed 里有 ${changedUser.length} 条像用户可见，但只升了 PATCH：`
      + '确认它们是「修 bug 导致的可见变化」（PATCH），而不是「新增能力 / 不兼容」（MINOR / MAJOR）');
  }
  if ((level === 'major' || level === 'minor') && !addedUser.length && !removedAll.length) {
    warn(`版本号升了 ${level.toUpperCase()}（v${latest} → v${version}），但没有用户可见的 Added、也没有 Removed：`
      + '按规则这档只升 PATCH 就够，确认不是误升');
  }
  if (level === 'build') {
    warn(`版本号用了第 4 段（v${latest} → v${version}）：按规则它只用于「同一版本需要老用户重新拉一遍」，确认是这个场景`);
  }
}

// ---------- 输出 ----------
const C = { red: '\x1b[31m', yellow: '\x1b[33m', green: '\x1b[32m', dim: '\x1b[2m', off: '\x1b[0m' };
for (const m of passed) console.log(`  ${C.green}✓${C.off} ${m}`);
for (const m of warnings) console.log(`  ${C.yellow}⚠${C.off} ${m}`);
for (const m of problems) console.log(`  ${C.red}✗${C.off} ${m}`);

console.log('');
if (problems.length) {
  console.log(`${C.red}发版自检未通过${C.off}：${problems.length} 个阻断项、${warnings.length} 个警告`);
  process.exit(1);
}
console.log(`${C.green}发版自检通过${C.off}：v${version}${warnings.length ? `（${warnings.length} 个警告，见上）` : ''}`);
console.log(`${C.dim}提醒：自检覆盖不到真机行为。定位/滚动/定时器/无障碍这类改动仍要按 doc/testing.md 手动过一遍。${C.off}`);
