/**
 * 定位并调用 OpenCLI CLI。
 *
 * 关键点（都是实测踩出来的）：
 *  - CLI 入口是 <runtime>/dist/src/main.js，必须用 node 跑，不能直接跑。
 *  - 输出可能前面混着警告行（��如 junction EPERM），所以 JSON 要从后往前找。
 *  - 上游 manifest 里标 positional 的参数是位置参数，拼命令时不能加 --。
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

let cachedRuntime = null;

/** 找 OpenCLI 的 runtime 目录（含 dist/src/main.js）。 */
export function resolveRuntime() {
  if (cachedRuntime !== null) return cachedRuntime;
  const candidates = [];
  if (process.env.OPENCLI_RUNTIME) candidates.push(process.env.OPENCLI_RUNTIME);
  const local = process.env.LOCALAPPDATA;
  if (local) candidates.push(path.join(local, 'OpenCLI-zh', 'runtime'));
  // 从本文件向上找（工作流包和便携包放在同一个目录树时）
  let dir = HERE;
  for (let i = 0; i < 6; i += 1) {
    candidates.push(path.join(dir, 'runtime'));
    candidates.push(path.join(dir, 'OpenCLI-zh', 'runtime'));
    dir = path.dirname(dir);
  }
  for (const c of candidates) {
    if (c && fs.existsSync(path.join(c, 'dist', 'src', 'main.js'))) {
      cachedRuntime = c;
      return cachedRuntime;
    }
  }
  cachedRuntime = false;
  return false;
}

export function runtimeMissing() {
  return resolveRuntime() === false;
}

/** 从混杂输出里抠出 JSON（从后往前找第一个能解析的 JSON 行）。 */
export function extractJson(text) {
  if (!text) return null;
  const trimmed = text.trim();
  try { return JSON.parse(trimmed); } catch { /* 继续 */ }
  const lines = trimmed.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const s = lines[i].trim();
    if (!s.startsWith('{') && !s.startsWith('[')) continue;
    try { return JSON.parse(s); } catch { /* 下一行 */ }
  }
  const i = trimmed.indexOf('{');
  if (i >= 0) {
    try { return JSON.parse(trimmed.slice(i)); } catch { /* 放弃 */ }
  }
  return null;
}

/**
 * 调一条 opencli 命令。
 * @returns {Promise<{code:number, stdout:string, stderr:string, json:any, argv:string[]}>}
 */
export function runOpenCli(argv, { timeout = 90000 } = {}) {
  const runtime = resolveRuntime();
  if (runtime === false) {
    return Promise.resolve({
      code: -1, stdout: '', stderr: '找不到 OpenCLI runtime',
      json: null, argv,
    });
  }
  const entry = path.join(runtime, 'dist', 'src', 'main.js');
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [entry, ...argv], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      try { child.kill(); } catch { /* 已退出 */ }
      resolve({ code: 75, stdout, stderr: `${stderr}\n超时 ${timeout}ms`, json: extractJson(stdout), argv });
    }, timeout);
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', (err) => {
      if (done) return;
      done = true; clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: String(err), json: extractJson(stdout), argv });
    });
    child.on('close', (code) => {
      if (done) return;
      done = true; clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr, json: extractJson(stdout), argv });
    });
  });
}

/** 同步版，用于启动前的一次性探测。 */
export function runOpenCliSync(argv, { timeout = 60000 } = {}) {
  const runtime = resolveRuntime();
  if (runtime === false) {
    return { code: -1, stdout: '', stderr: '找不到 OpenCLI runtime', json: null, argv };
  }
  const entry = path.join(runtime, 'dist', 'src', 'main.js');
  const r = spawnSync(process.execPath, [entry, ...argv], {
    encoding: 'utf8', timeout, windowsHide: true, maxBuffer: 32 * 1024 * 1024,
  });
  return {
    code: r.status ?? -1,
    stdout: r.stdout || '',
    stderr: r.stderr || '',
    json: extractJson(r.stdout || ''),
    argv,
  };
}

/** Chrome 扩展是否已连接（决定要不要跑需要插件的源）。 */
export function isExtensionConnected() {
  const r = runOpenCliSync(['daemon', 'status'], { timeout: 30000 });
  return Boolean(r.json?.data?.extensionConnected);
}