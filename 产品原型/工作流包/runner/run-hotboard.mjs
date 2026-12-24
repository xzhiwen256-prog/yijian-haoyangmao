#!/usr/bin/env node
/**
 * 场景 1 · 每日全网热榜选题早报
 *
 * 用法：
 *   node run-hotboard.mjs                 默认配置（8 个源，免插件源优先）
 *   node run-hotboard.mjs --limit 5       每个源取 5 条
 *   node run-hotboard.mjs --only toutiao,v2ex
 *   node run-hotboard.mjs --tier free     只跑免插件的源
 *   node run-hotboard.mjs --out D:\早报    指定输出目录
 *   node run-hotboard.mjs --json          只把 JSON 打到 stdout（不写文件）
 *   node run-hotboard.mjs --list          列出所有源
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runOpenCli, isExtensionConnected, runtimeMissing } from './lib/opencli.mjs';
import { classify, shouldRetry, KINDS } from './lib/errors.mjs';
import { normalizeRows } from './lib/normalize.mjs';
import { writeOutputs } from './lib/export.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORKFLOW_PATH = path.join(HERE, '..', 'workflows', '01-hotboard-daily.json');

const C = { reset: '\x1b[0m', bold: '\x1b[1m', dim: '\x1b[2m', red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', blue: '\x1b[36m', gray: '\x1b[90m' };
const tty = Boolean(process.stdout.isTTY);
const paint = (code, s) => (tty ? `${code}${s}${C.reset}` : s);

/* stdout 分流：--json 时 stdout 只能是 JSON 本身，人话一律静音 */
let jsonMode = false;
const out = (s) => { if (!jsonMode) process.stdout.write(`${s}\n`); };

/* ---------------------------------------------------------- 参数 */

function parseArgs(argv) {
  const opt = {
    limit: null, only: null, tier: null, out: null, json: false, list: false, workflow: WORKFLOW_PATH,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--limit') opt.limit = Number(argv[++i]);
    else if (a === '--only') opt.only = String(argv[++i]).split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--tier') opt.tier = String(argv[++i]);
    else if (a === '--out') opt.out = path.resolve(String(argv[++i]));
    else if (a === '--workflow') opt.workflow = path.resolve(String(argv[++i]));
    else if (a === '--json') opt.json = true;
    else if (a === '--list') opt.list = true;
    else if (a === '--help' || a === '-h') opt.help = true;
    else if (a.startsWith('--limit=')) opt.limit = Number(a.split('=')[1]);
    else if (a.startsWith('--only=')) opt.only = a.split('=')[1].split(',').map((s) => s.trim()).filter(Boolean);
    else if (a.startsWith('--tier=')) opt.tier = a.split('=')[1];
    else if (a.startsWith('--out=')) opt.out = path.resolve(a.split('=')[1]);
  }
  return opt;
}

function usage() {
  console.log([
    '每日全网热榜选题早报',
    '',
    '  --limit N     每个源取 N 条（默认取工作流里的设置）',
    '  --only a,b    只跑指定的源（用源 id，见 --list）',
    '  --tier free   只跑免插件的源（ext = 需要 Chrome 扩展）',
    '  --out DIR     输出目录（默认 ../输出）',
    '  --json        只把 JSON 打到 stdout，不写文件',
    '  --list        列出所有源',
  ].join('\n'));
}

/* ---------------------------------------------------------- 主流程 */

const opt = parseArgs(process.argv.slice(2));
if (opt.help) { usage(); process.exit(0); }
jsonMode = opt.json;

if (!fs.existsSync(opt.workflow)) {
  console.error(paint(C.red, `找不到工作流配置：${opt.workflow}`));
  process.exit(2);
}
const wf = JSON.parse(fs.readFileSync(opt.workflow, 'utf8'));

if (opt.list) {
  out('');
  out(`${wf.name} —— ${wf.description}`);
  out('');
  for (const s of wf.sources) {
    const tier = s.tier === 'free' ? '免插件' : '需扩展';
    out(`  ${paint(C.bold, s.id.padEnd(12))} ${String(s.platform).padEnd(10)} ${paint(C.gray, tier)}  ${s.argv.join(' ')}`);
  }
  out('');
  process.exit(0);
}

if (runtimeMissing()) {
  console.error(paint(C.red, '找不到 OpenCLI runtime。请先跑一遍「一键安装.cmd」，或设置环境变量 OPENCLI_RUNTIME 指向 runtime 目录。'));
  process.exit(2);
}

const limit = Number.isFinite(opt.limit) && opt.limit > 0 ? opt.limit : (wf.limitDefault || 10);
let sources = wf.sources.slice();
if (opt.only) sources = sources.filter((s) => opt.only.includes(s.id));
if (opt.tier) sources = sources.filter((s) => s.tier === opt.tier);

if (!sources.length) {
  console.error(paint(C.red, '没有匹配的源。用 --list 看看有哪些。'));
  process.exit(2);
}

// 扩展状态决定要不要跑需要插件的源
let extConnected = false;
const needExt = sources.some((s) => s.tier === 'ext');
if (needExt) {
  extConnected = isExtensionConnected();
  if (!extConnected) {
    out(paint(C.yellow, '  ! Chrome 扩展未连接，需要插件的源会被跳过（免插件的源照常跑）'));
  }
}

const t0 = Date.now();
out('');
out(paint(C.bold + C.blue, `  ${wf.name}`));
out(paint(C.gray, `  ${new Date().toLocaleString('zh-CN')}　每个源 ${limit} 条　共 ${sources.length} 个源`));
out('');

const fetchedAt = new Date().toISOString();
const failures = [];

async function runSource(src) {
  const argv = src.argv.map((a) => (a === '@limit' ? String(limit) : a));
  if (src.tier === 'ext' && !extConnected) {
    return {
      src, skipped: true,
      reason: { kind: KINDS.NEED_EXTENSION, label: '未解锁（Chrome 扩展未连接）', detail: '', hint: '装上扩展并打开 Chrome 后重跑' },
    };
  }
  let res = await runOpenCli(argv, { timeout: 90000 });
  let info = classify(res);
  if (shouldRetry(info.kind)) {
    await new Promise((r) => setTimeout(r, 2500));
    res = await runOpenCli(argv, { timeout: 90000 });
    info = classify(res);
  }
  return { src, res, info };
}

// 并发跑，但错开一点，别把站点当靶子打。结果按 sources 原顺序归档，保证输出稳定
const results = new Array(sources.length);
const queue = sources.map((s, i) => i);
const CONCURRENCY = 3;
async function worker() {
  for (;;) {
    const idx = queue.shift();
    if (idx === undefined) return;
    const r = await runSource(sources[idx]);
    results[idx] = r;
    const label = r.skipped
      ? paint(C.gray, '跳过')
      : (r.info.kind === KINDS.OK ? paint(C.green, '正常') : paint(C.yellow, r.info.label));
    out(`  ${label}  ${sources[idx].platform}`);
  }
}
await Promise.all(Array.from({ length: Math.min(CONCURRENCY, sources.length) }, worker));

// 归集
const groups = [];
for (const r of results) {
  if (!r) continue;
  if (r.skipped) {
    failures.push({ platform: r.src.platform, source: r.src.id, kind: r.reason.kind, label: r.reason.label, detail: r.reason.detail, hint: r.reason.hint });
    continue;
  }
  if (r.info.kind !== KINDS.OK) {
    failures.push({ platform: r.src.platform, source: r.src.id, kind: r.info.kind, label: r.info.label, detail: r.info.detail, hint: r.info.hint });
    continue;
  }
  const rows = normalizeRows(r.src, r.res.json?.data, fetchedAt);
  if (!rows.length) {
    failures.push({ platform: r.src.platform, source: r.src.id, kind: KINDS.EMPTY, label: '返回空列表', detail: '', hint: '可能是这个站点需要登录，或今天没有内容' });
    continue;
  }
  groups.push({ platform: r.src.platform, source: r.src.id, tier: r.src.tier, rows });
}

// 汇总表
const all = groups.flatMap((g) => g.rows);
out('');
if (all.length) {
  const wPlat = Math.max(8, ...groups.map((g) => g.platform.length * 2));
  out(paint(C.gray, '  ' + '平台'.padEnd(wPlat - 2) + '  ' + '标题'.padEnd(46) + '指标'));
  for (const g of groups) {
    for (const r of g.rows) {
      const metric = r.metric_name ? `${r.metric_name} ${r.metric_text}` : '';
      out(`  ${g.platform.padEnd(wPlat - 2)}  ${String(r.title).slice(0, 22).padEnd(23)} ${metric}`);
    }
  }
  out('');
}
out(paint(C.green, `  成功 ${groups.length} 个源 / ${all.length} 条　耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s`));
if (failures.length) {
  out(paint(C.yellow, `  未取到 ${failures.length} 个源：`));
  for (const f of failures) {
    out(paint(C.gray, `    - ${f.platform}：${f.label}${f.detail ? '（' + f.detail.slice(0, 70) + '）' : ''}`));
  }
}

if (opt.json) {
  console.log(JSON.stringify({ name: wf.name, fetched_at: fetchedAt, groups, failures }, null, 2));
  process.exit(all.length ? 0 : 1);
}

const outDir = opt.out || path.join(HERE, '..', '输出');
const stamp = new Date().toISOString().slice(0, 10);
const files = writeOutputs(outDir, wf.outputPrefix || '早报', {
  name: wf.name, fetchedAt, groups, failures, stamp,
});
out('');
out(paint(C.gray, '  已保存：'));
for (const [k, p] of Object.entries(files)) out(paint(C.gray, `    ${k.padEnd(6)} ${p}`));
out('');

process.exit(all.length ? 0 : 1);