#!/usr/bin/env node
/**
 * 查上游 manifest：某个站点到底有哪些命令、参数怎么传、返回哪些字段。
 *
 * 用法：
 *   node manifest-info.mjs <manifest.json> zhihu,weibo
 *   node manifest-info.mjs <manifest.json> --all
 *
 * 为什么要这个：上游 manifest 里标了 positional 的参数必须按位置传，
 * 参数名改一个字就报 unknown option（退出码 2）。
 * 改工作流配置之前先来这里查，别靠猜。
 */

import * as fs from 'node:fs';

const file = process.argv[2];
const filter = process.argv[3];

if (!file) {
  console.error('用法: node manifest-info.mjs <manifest.json> [站点1,站点2|--all]');
  process.exit(2);
}

const m = JSON.parse(fs.readFileSync(file, 'utf8'));
const arr = Array.isArray(m) ? m : (m.commands || m.entries || Object.values(m));
const want = filter && filter !== '--all'
  ? new Set(filter.split(',').map((s) => s.trim()).filter(Boolean))
  : null;

for (const e of arr) {
  const site = e.site || (e.command || '').split('/')[0];
  if (want && !want.has(site)) continue;
  const cmd = e.command || `${site} ${e.name || ''}`;
  console.log(`\n=== ${cmd} ===`);
  console.log(`  access=${e.access ?? '?'}  browser=${e.browser ?? '?'}  strategy=${e.strategy ?? '?'}`);
  const args = (e.args || []).map((a) => `${a.name}${a.positional ? '(位置)' : ''}${a.required ? '*' : ''}${a.default !== undefined ? `=${a.default}` : ''}:${a.type || '?'}`);
  console.log(`  参数: ${args.length ? args.join('  ') : '无'}`);
  console.log(`  字段: ${(e.columns || []).join(', ') || '未声明'}`);
}
console.log('');