#!/usr/bin/env node
/**
 * OpenCLI 中文增强版 · 一键安装向导
 *
 * 作用：把「解压出来的文件夹」变成「桌面上能双击、能自检、能用」的安装。
 * 用法：
 *   node setup.mjs              交互式安装向导
 *   node setup.mjs --diagnose   只跑体检，输出可复制的报告
 *   node setup.mjs --uninstall  卸载（删安装目录 + 快捷方式，不动 ~/.opencli 的用户适配器）
 *   node setup.mjs --silent     不提问，全自动
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.resolve(HERE, '..');                 // 便携包根（OpenCLI-zh/）
const SRC_RUNTIME = path.join(SRC_ROOT, 'runtime');
const SRC_NODE = path.join(SRC_ROOT, 'node.exe');

const LOCAL = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
// 可用 OPENCLI_INSTALL_DIR 覆盖（便携模式 / 绿色版）
const INSTALL_DIR = process.env.OPENCLI_INSTALL_DIR || path.join(LOCAL, 'OpenCLI-zh');
const INSTALL_RUNTIME = path.join(INSTALL_DIR, 'runtime');

const OPENCLI_HOME = path.join(os.homedir(), '.opencli');
const HOST_DIR = path.join(OPENCLI_HOME, 'node_modules', '@jackwener');
const HOST_LINK = path.join(HOST_DIR, 'opencli');

const EXT_ID = 'ildkmabpimmkaediidaifkhjpohdnifk';
const STORE_URL = `https://chromewebstore.google.com/detail/opencli/${EXT_ID}`;

const ARGS = process.argv.slice(2);
const SILENT = ARGS.includes('--silent');
const MODE = ARGS.includes('--diagnose') ? 'diagnose'
  : ARGS.includes('--uninstall') ? 'uninstall'
  : ARGS.includes('--silent') ? 'install' : 'install';

/* ---------------------------------------------------------------- 输出 */

const C = {
  reset: '\x1b[0m', bold: '\x1b[1m', dim: '\x1b[2m',
  red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m',
  blue: '\x1b[36m', gray: '\x1b[90m',
};
const tty = Boolean(process.stdout.isTTY);
const paint = (code, s) => (tty ? `${code}${s}${C.reset}` : s);

let stepNo = 0;
const STEP_TOTAL = 6;
const step = (title) => {
  stepNo += 1;
  console.log('');
  console.log(paint(C.bold + C.blue, `[${stepNo}/${STEP_TOTAL}] ${title}`));
};
const ok = (m) => console.log(paint(C.green, '  [OK] ') + m);
const warn = (m) => console.log(paint(C.yellow, '  [!] ') + m);
const bad = (m) => console.log(paint(C.red, '  [X] ') + m);
const note = (m) => console.log(paint(C.gray, '       ' + m));

const heading = (title) => {
  console.log('');
  console.log(paint(C.bold, '========================================================'));
  console.log(paint(C.bold, '  ' + title));
  console.log(paint(C.bold, '========================================================'));
};

/* ---------------------------------------------------------------- 工具 */

function whichChrome() {
  const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const la = process.env.LOCALAPPDATA || '';
  const cands = [
    path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(la, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ].filter(Boolean);
  return cands.find((p) => fs.existsSync(p)) || null;
}

/** 同步睡 ms，不占事件循环。 */
function sleepSync(ms) {
  const sab = new SharedArrayBuffer(4);
  Atomics.wait(new Int32Array(sab), 0, 0, ms);
}

/** Chrome 是否正在运行。扩展依附于 Chrome 进程，不开 Chrome 就永远连不上。 */
function chromeRunning() {
  const r = spawnSync('tasklist', ['/FI', 'IMAGENAME eq chrome.exe', '/NH'], {
    encoding: 'utf8', windowsHide: true,
  });
  return (r.stdout || '').toLowerCase().includes('chrome.exe');
}

function launchChrome(chromeExe, url) {
  if (!chromeExe) return false;
  try {
    // 必须异步分离启动：Chrome 是常驻进程，spawnSync 会一直等它退出
    const child = spawn(chromeExe, url ? [url] : ['about:blank'], {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

function desktopDir() {
  // 优先读注册表（OneDrive 可能把桌面重定向过）
  const r = spawnSync('reg', [
    'query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders',
    '/v', 'Desktop',
  ], { encoding: 'utf8', windowsHide: true });
  const m = (r.stdout || '').match(/Desktop\s+REG_EXPAND_SZ\s+(.+)/);
  if (m) {
    const raw = m[1].trim();
    const expanded = raw.replace(/%([A-Za-z_]+)%/g, (_, k) => process.env[k] || '');
    if (expanded && fs.existsSync(expanded)) return expanded;
  }
  const fallback = path.join(os.homedir(), 'Desktop');
  return fs.existsSync(fallback) ? fallback : null;
}

function startMenuDir() {
  const appdata = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(appdata, 'Microsoft', 'Windows', 'Start Menu', 'Programs');
}

function parseJson(text) {
  if (!text) return null;
  const i = text.indexOf('{');
  if (i < 0) return null;
  try {
    return JSON.parse(text.slice(i));
  } catch {
    return null;
  }
}

/** 调 opencli CLI。优先用安装后的 runtime，没装则回退到源目录。 */
function runCli(args, opts = {}) {
  let runtime = opts.runtime || INSTALL_RUNTIME;
  let node = opts.node || path.join(INSTALL_DIR, 'node.exe');
  if (!fs.existsSync(path.join(runtime, 'dist', 'src', 'main.js'))) {
    runtime = SRC_RUNTIME;
    node = SRC_NODE;
  }
  const entry = path.join(runtime, 'dist', 'src', 'main.js');
  if (!fs.existsSync(entry)) return { code: -1, stdout: '', stderr: 'runtime 不存在' };
  const r = spawnSync(node, [entry, ...args], {
    encoding: 'utf8',
    timeout: opts.timeout || 120000,
    windowsHide: true,
    env: { ...process.env, ...(opts.env || {}) },
  });
  return { code: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

/** 轮询等待 Chrome 扩展连上 daemon。扩展是异步握手的，刚起 daemon 时第一条命令常会失败。 */
function waitForExtension(timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const r = runCli(['daemon', 'status'], { timeout: 20000 });
    const j = parseJson(r.stdout);
    if (j?.data?.extensionConnected) return Date.now() - start;
    sleepSync(1000);
  }
  return Date.now() - start;
}

function openUrl(url) {
  spawnSync('cmd', ['/c', 'start', '', url], { windowsHide: true });
}

function createShortcut(lnkPath, target, args, workDir, desc) {
  const ps = [
    '$ErrorActionPreference = \'Stop\'',
    '$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:OC_LNK)',
    '$s.TargetPath = $env:OC_TARGET',
    '$s.Arguments = $env:OC_ARGS',
    '$s.WorkingDirectory = $env:OC_WORKDIR',
    '$s.Description = $env:OC_DESC',
    '$s.Save()',
  ].join('; ');
  const r = spawnSync('powershell.exe', [
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps,
  ], {
    windowsHide: true,
    encoding: 'utf8',
    env: {
      ...process.env,
      OC_LNK: lnkPath,
      OC_TARGET: target,
      OC_ARGS: args || '',
      OC_WORKDIR: workDir || '',
      OC_DESC: desc || '',
    },
  });
  return r.status === 0;
}

function humanSize(bytes) {
  if (!bytes) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB'];
  let n = bytes;
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i += 1; }
  return `${n.toFixed(i ? 1 : 0)} ${u[i]}`;
}

function dirSize(dir) {
  let total = 0;
  const walk = (d) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) walk(p);
      else { try { total += fs.statSync(p).size; } catch {} }
    }
  };
  walk(dir);
  return total;
}

/* ---------------------------------------------------------------- 宿主链接 */

/**
 * 让 ~/.opencli/node_modules/@jackwener/opencli 指向 runtime。
 * 优先用目录 junction（省 26MB）；建不了就退化成真实目录副本。
 * 这个降级是必须的：部分受限环境下 node.exe 没有创建符号链接的权限。
 */
function ensureHostLink(runtimeDir) {
  fs.mkdirSync(HOST_DIR, { recursive: true });

  const cur = fs.lstatSync(HOST_LINK, { throwIfNoEntry: false });
  if (cur) {
    try {
      if (fs.realpathSync(HOST_LINK) === fs.realpathSync(runtimeDir)) {
        return { mode: 'junction', ok: true, detail: '已指向正确位置' };
      }
    } catch {}
  }

  // 尝试 junction
  const staged = `${HOST_LINK}.tmp-${Date.now()}`;
  try {
    fs.symlinkSync(runtimeDir, staged, 'junction');
    if (cur) {
      const backup = `${HOST_LINK}.old-${Date.now()}`;
      try { fs.renameSync(HOST_LINK, backup); } catch {}
      try { fs.rmSync(backup, { recursive: true, force: true }); } catch {}
    }
    fs.renameSync(staged, HOST_LINK);
    return { mode: 'junction', ok: true, detail: '已建立目录链接' };
  } catch (err) {
    try { fs.rmSync(staged, { force: true }); } catch {}
    // 降级：真实目录副本
    try {
      if (cur) {
        if (cur.isSymbolicLink()) fs.unlinkSync(HOST_LINK);
        else fs.rmSync(HOST_LINK, { recursive: true, force: true });
      }
      fs.cpSync(runtimeDir, HOST_LINK, { recursive: true, force: true });
      return { mode: 'copy', ok: true, detail: `权限受限，已改用目录副本（${err.code || 'EPERM'}）` };
    } catch (err2) {
      return { mode: 'copy', ok: false, detail: err2.message };
    }
  }
}

/* ---------------------------------------------------------------- 安装 */

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function doInstall() {
  heading('OpenCLI 中文增强版 · 一键安装向导');
  console.log(paint(C.gray, `  安装目标：${INSTALL_DIR}`));

  /* 1 环境 */
  step('检查运行环境');
  const chrome = whichChrome();
  if (chrome) ok(`检测到 Chrome：${chrome}`);
  else { bad('没有检测到 Chrome'); note('OpenCLI 依赖你自己的 Chrome（读取已登录的会话），请先安装 Chrome。'); }

  const sysNode = spawnSync('node', ['--version'], { encoding: 'utf8', windowsHide: true });
  if (sysNode.status === 0) ok(`检测到系统 Node：${(sysNode.stdout || '').trim()}`);
  else note('没有系统 Node —— 不影响，我们会用自带的便携 Node。');

  if (!fs.existsSync(SRC_RUNTIME)) {
    bad(`源目录不完整，缺少 runtime：${SRC_RUNTIME}`);
    process.exitCode = 1;
    return;
  }
  ok(`安装包完整：runtime ${humanSize(dirSize(SRC_RUNTIME))}，1300+ 条命令 / 176 个站点`);

  /* 2 复制 */
  step('复制到安装目录');

  // 先停掉旧的后台服务：它正占用 node.exe，不停会 EBUSY 复制失败
  for (const oldRuntime of [INSTALL_RUNTIME, SRC_RUNTIME]) {
    if (!fs.existsSync(path.join(oldRuntime, 'dist', 'src', 'main.js'))) continue;
    const stop = runCli(['daemon', 'stop'], { runtime: oldRuntime, timeout: 30000 });
    if (stop.code === 0) ok('已停止旧的后台服务');
  }
  sleepSync(1500);

  const alreadyThere = path.resolve(INSTALL_DIR).toLowerCase() === path.resolve(SRC_ROOT).toLowerCase();
  if (alreadyThere) {
    ok('当前就是安装目录，跳过复制');
  } else {
    try {
      fs.mkdirSync(INSTALL_DIR, { recursive: true });
      if (fs.existsSync(path.join(INSTALL_DIR, 'runtime'))) {
        fs.rmSync(path.join(INSTALL_DIR, 'runtime'), { recursive: true, force: true });
      }
      copyDir(SRC_RUNTIME, INSTALL_RUNTIME);
      if (fs.existsSync(SRC_NODE)) {
        const dstNode = path.join(INSTALL_DIR, 'node.exe');
        try { fs.copyFileSync(SRC_NODE, dstNode); }
        catch (err) {
          if (err.code !== 'EBUSY') throw err;
          sleepSync(2000); // 刚停的服务可能还没释放文件句柄
          fs.copyFileSync(SRC_NODE, dstNode);
        }
      }
      if (fs.existsSync(path.join(SRC_ROOT, 'opencli-zh.cmd'))) {
        fs.copyFileSync(path.join(SRC_ROOT, 'opencli-zh.cmd'), path.join(INSTALL_DIR, 'opencli-zh.cmd'));
      }
      copyDir(path.join(SRC_ROOT, 'setup'), path.join(INSTALL_DIR, 'setup'));
      ok(`已安装到 ${INSTALL_DIR}（${humanSize(dirSize(INSTALL_DIR))}）`);
    } catch (err) {
      bad(`复制失败：${err.message}`);
      process.exitCode = 1;
      return;
    }
  }

  /* 3 宿主链接 */
  step('配置适配器运行环境');
  const link = ensureHostLink(INSTALL_RUNTIME);
  if (link.ok) {
    ok(`用户适配器宿主：${link.detail}`);
    if (link.mode === 'copy') note('目录副本模式下，用户新增的适配器会自动生效；升级后请重跑一次本向导。');
  } else {
    bad(`用户适配器宿主配置失败：${link.detail}`);
    note('这会影响「新增自定义适配器」，但不影响内置的 176 个站点。');
  }

  /* 4 扩展 */
  step('启动后台服务并连接 Chrome 扩展');
  runCli(['daemon', 'restart'], { timeout: 60000 });

  if (!chromeRunning()) {
    warn('Chrome 没有在运行 —— 扩展依附于 Chrome，不打开就永远连不上');
    if (launchChrome(chrome)) {
      ok('已帮你打开 Chrome，等它启动…');
      sleepSync(4000);
    } else {
      note('没能自动打开 Chrome，请你手动打开一次 Chrome。');
    }
  } else {
    ok('Chrome 正在运行');
  }

  const waited = waitForExtension(30000);
  const st = runCli(['daemon', 'status'], { timeout: 60000 });
  const stJson = parseJson(st.stdout);
  const connected = Boolean(stJson?.data?.extensionConnected);
  if (connected) {
    ok(`扩展已连接（版本 ${stJson?.data?.extensionVersion || '?'}，等待 ${waited} ms）`);
  } else {
    warn('Chrome 扩展没有连上 —— 大概率是扩展还没装');
    note('OpenCLI 需要一个 Chrome 扩展来读取你已登录的页面。按下面三步装：');
    note('  1) 点下面的链接打开扩展商店页面');
    note('  2) 点右上角「添加至 Chrome」，弹窗里点「添加扩展」');
    note('  3) 回到这里重跑：node setup/setup.mjs --diagnose');
    console.log('');
    console.log('     ' + STORE_URL);
    console.log('');
    if (!SILENT) openUrl(STORE_URL);
  }

  /* 5 冒烟测试 */
  step('冒烟测试（确认真的能抓到数据）');
  console.log(paint(C.gray, '    分两组：免插件就能用的，和装了插件才能用的'));
  console.log('');
  // 第一组：不需要 Chrome 扩展、免登录（产品核心能力，装完就能用）
  const core = [
    { name: '今日头条热榜（免插件·免登录）', args: ['toutiao', 'hot', '--limit', '1', '-f', 'json'] },
    { name: 'V2EX 热榜（免插件·免登录）', args: ['v2ex', 'hot', '--limit', '1', '-f', 'json'] },
  ];
  let coreOk = 0;
  for (const s of core) {
    const r = runCli(s.args, { timeout: 90000 });
    const j = parseJson(r.stdout);
    const rows = Array.isArray(j?.data) ? j.data.length : 0;
    if (rows > 0) { ok(`${s.name} → 抓到 ${rows} 条`); coreOk += 1; }
    else { warn(`${s.name} → 没跑通`); note((r.stderr || '').trim().split('\n').slice(0, 1).join('')); }
  }
  console.log('');
  // 第二组：需要 Chrome 扩展（增强能力）
  const ext = [
    { name: 'B站实时榜（需插件）', args: ['bilibili', 'ranking', '--limit', '1', '-f', 'json'] },
  ];
  let extOk = 0;
  for (const s of ext) {
    const r = runCli(s.args, { timeout: 90000 });
    const j = parseJson(r.stdout);
    const rows = Array.isArray(j?.data) ? j.data.length : 0;
    if (rows > 0) { ok(`${s.name} → 抓到 ${rows} 条`); extOk += 1; }
    else { warn(`${s.name} → 没跑通（这个站点需要 Chrome 插件）`); }
  }
  console.log('');
  if (coreOk > 0) {
    ok(`核心功能已验证可用：${coreOk}/${core.length} 条免插件命令正常`);
    note('这意味着你现在不装 Chrome 插件也能用（内置 311 条免插件命令，覆盖 81 个站点）。');
  } else {
    bad('核心功能也没跑通');
    note('常见原因：网络不通 / 被墙、或站点临时改版。装好插件后再跑一次体检看看。');
  }
  if (extOk === 0) {
    warn('需要插件的那部分还没解锁 —— 装上 Chrome 扩展后会多出 966 条命令');
  }

  /* 6 快捷方式 + 报告 */
  step('创建桌面快捷方式');
  const target = path.join(INSTALL_DIR, 'opencli-zh.cmd');
  const made = [];
  const desk = desktopDir();
  if (desk) {
    const lnk = path.join(desk, 'OpenCLI 中文增强版.lnk');
    if (createShortcut(lnk, process.env.ComSpec || 'cmd.exe', `/c ""${target}""`, INSTALL_DIR, 'OpenCLI 中文增强版 · 命令行')) {
      made.push(lnk);
      ok(`桌面快捷方式：${lnk}`);
    } else {
      warn('桌面快捷方式创建失败（可以手动去安装目录双击 opencli-zh.cmd）');
    }
  }
  try {
    const sm = startMenuDir();
    fs.mkdirSync(sm, { recursive: true });
    const lnk = path.join(sm, 'OpenCLI 中文增强版.lnk');
    if (createShortcut(lnk, process.env.ComSpec || 'cmd.exe', `/c ""${target}""`, INSTALL_DIR, 'OpenCLI 中文增强版 · 命令行')) {
      made.push(lnk);
      ok('开始菜单快捷方式已创建');
    }
  } catch {
    warn('开始菜单快捷方式创建失败（不影响使用）');
  }
  if (!made.length) note('没创建快捷方式也不影响：直接去安装目录双击 opencli-zh.cmd 即可。');

  heading('安装完成');
  console.log('');
  console.log('  下一步：');
  console.log('    · 双击桌面上的「OpenCLI 中文增强版」打开命令行');
  console.log(`    · 试试：opencli bilibili ranking --limit 5`);
  console.log(`    · 看看有哪些能用的：opencli list`);
  console.log(`    · 体检：node "${path.join(INSTALL_DIR, 'setup', 'setup.mjs')}" --diagnose`);
  console.log('');
  console.log(paint(C.gray, `  安装目录：${INSTALL_DIR}`));
  console.log('');
}

/* ---------------------------------------------------------------- 体检 */

function doDiagnose() {
  heading('OpenCLI 中文增强版 · 体检报告');
  const rows = [];
  const push = (k, v) => rows.push(`${k.padEnd(18)} : ${v}`);

  push('检测时间', new Date().toLocaleString('zh-CN'));
  push('操作系统', `${os.type()} ${os.release()} (${os.arch()})`);
  push('安装目录', fs.existsSync(INSTALL_DIR) ? INSTALL_DIR : `（未安装：${INSTALL_DIR}）`);
  push('安装包目录', SRC_ROOT);

  const chrome = whichChrome();
  push('Chrome', chrome || '未检测到');

  const sn = spawnSync('node', ['--version'], { encoding: 'utf8', windowsHide: true });
  push('系统 Node', sn.status === 0 ? (sn.stdout || '').trim() : '未安装（用自带 Node，不影响）');
  push('自带 Node', fs.existsSync(path.join(INSTALL_DIR, 'node.exe')) ? '已安装' : '未安装');

  const hl = fs.lstatSync(HOST_LINK, { throwIfNoEntry: false });
  let hostInfo = '未配置';
  if (hl) {
    try {
      const real = fs.realpathSync(HOST_LINK);
      hostInfo = hl.isSymbolicLink()
        ? `目录链接 → ${real}`
        : `目录副本（${humanSize(dirSize(HOST_LINK))}）`;
    } catch {
      hostInfo = '存在但指向失效（重跑安装向导可修复）';
    }
  }
  push('适配器宿主', hostInfo);

  const st = runCli(['daemon', 'status'], { timeout: 60000 });
  const j = parseJson(st.stdout);
  const d = j?.data || {};
  push('daemon', d.running ? `运行中 (pid ${d.pid}, 端口 ${d.port}, ${d.memoryMB}MB)` : '未运行');
  push('浏览器扩展', d.extensionConnected
    ? `已连接（${d.extensionId} v${d.extensionVersion}）`
    : '未连接 —— 需要在 Chrome 商店装扩展并重启 Chrome');

  const smoke = runCli(['bilibili', 'ranking', '--limit', '1'], { timeout: 90000 });
  const sj = parseJson(smoke.stdout);
  push('数据连通性', Array.isArray(sj?.data) && sj.data.length
    ? '正常（B站实时榜可取到数据）'
    : '未通过 —— 装好扩展后重试');

  console.log('');
  for (const r of rows) console.log('  ' + r);
  console.log('');
  console.log(paint(C.gray, '  （把这段发给技术支持即可定位问题）'));
  console.log('');

  const reportPath = path.join(OPENCLI_HOME, 'diagnose.txt');
  try {
    fs.mkdirSync(OPENCLI_HOME, { recursive: true });
    fs.writeFileSync(reportPath, rows.join('\n'), 'utf8');
    console.log(`  报告已保存：${reportPath}`);
  } catch {}
}

/* ---------------------------------------------------------------- 卸载 */

function doUninstall() {
  heading('OpenCLI 中文增强版 · 卸载');
  const removed = [];
  for (const lnk of [desktopDir(), startMenuDir()]) {
    if (!lnk) continue;
    const p = path.join(lnk, 'OpenCLI 中文增强版.lnk');
    if (fs.existsSync(p)) {
      try { fs.rmSync(p, { force: true }); removed.push(p); } catch {}
    }
  }
  if (removed.length) ok(`已删除快捷方式 ${removed.length} 个`);
  else warn('没有找到要删除的快捷方式');

  if (fs.existsSync(INSTALL_DIR)) {
    try {
      fs.rmSync(INSTALL_DIR, { recursive: true, force: true });
      ok(`已删除安装目录 ${INSTALL_DIR}`);
    } catch (err) {
      bad(`删除失败：${err.message}（请手动删这个文件夹）`);
    }
  } else ok('安装目录不存在，无需删除');

  note(`用户配置 ~${OPENCLI_HOME} 保留着（里面有你自己写的适配器，需要的话手动删）。`);
  note('Chrome 扩展需要自己去 chrome://extensions 里移除。');
}

/* ---------------------------------------------------------------- 入口 */

if (MODE === 'diagnose') doDiagnose();
else if (MODE === 'uninstall') doUninstall();
else doInstall();
