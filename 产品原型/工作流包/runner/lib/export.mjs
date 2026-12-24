/**
 * 导出：Markdown（人看）/ CSV（Excel 打开）/ JSONL（排错与二次加工）。
 *
 * 注意：CSV 前面加 UTF-8 BOM，Excel 打开中文才不乱码；
 * JSONL 一行一条，失败源也写进去（status=failed），方便排错。
 */

import * as fs from 'node:fs';
import * as path from 'node:path';

const BS = String.fromCharCode(92);

function escMd(s) {
  return String(s ?? '').replace(/\|/g, BS + '|').replace(/\n/g, ' ');
}

function escCsv(s) {
  const v = String(s ?? '');
  return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}

export function toMarkdown({ name, fetchedAt, groups, failures }) {
  const lines = [];
  lines.push(`# ${name}`);
  lines.push('');
  lines.push(`> 生成时间：${fetchedAt}　|　共 ${groups.reduce((n, g) => n + g.rows.length, 0)} 条`);
  lines.push('');

  if (groups.length) {
    lines.push('## 一览');
    lines.push('');
    lines.push('| 平台 | 排名 | 标题 | 指标 | 备注 |');
    lines.push('| --- | --- | --- | --- | --- |');
    for (const g of groups) {
      for (const r of g.rows) {
        const metric = r.metric_name ? `${r.metric_name} ${r.metric_text}` : '';
        lines.push(`| ${escMd(g.platform)} | ${escMd(r.rank)} | ${escMd(r.title)} | ${escMd(metric)} | ${escMd(r.extra)} |`);
      }
    }
    lines.push('');
  }

  for (const g of groups) {
    lines.push(`## ${g.platform}（${g.rows.length} 条）`);
    lines.push('');
    for (const r of g.rows) {
      const metric = r.metric_name ? `　\`${r.metric_name} ${r.metric_text}\`` : '';
      const extra = r.extra ? `　_${r.extra}_` : '';
      const link = r.url ? `　[原文](${r.url})` : '';
      lines.push(`${r.rank ? `**${r.rank}.** ` : ''}${r.title}${metric}${extra}${link}`);
    }
    lines.push('');
  }

  if (failures.length) {
    lines.push('## 没取到的源');
    lines.push('');
    lines.push('| 源 | 原因 | 说明 |');
    lines.push('| --- | --- | --- |');
    for (const f of failures) {
      lines.push(`| ${escMd(f.platform)} | ${escMd(f.label)} | ${escMd(f.detail || f.hint || '')} |`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function toCsv(rows) {
  const head = ['平台', '排名', '标题', '指标名', '指标值', '指标(可读)', '备注', '链接', '来源命令', '采集时间'];
  const lines = [head.join(',')];
  for (const r of rows) {
    lines.push([
      r.platform, r.rank, r.title, r.metric_name, r.metric_value, r.metric_text,
      r.extra, r.url, r.source, r.fetched_at,
    ].map(escCsv).join(','));
  }
  // 带 BOM，Excel 打开不乱码
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export function toJsonl(rows, failures) {
  const lines = rows.map((r) => JSON.stringify({ ...r, status: 'ok' }));
  for (const f of failures) {
    lines.push(JSON.stringify({
      platform: f.platform, source: f.source, status: 'failed',
      kind: f.kind, label: f.label, detail: f.detail, hint: f.hint,
    }));
  }
  return lines.join('\n') + '\n';
}

export function writeOutputs(outDir, prefix, { name, fetchedAt, groups, failures, stamp }) {
  fs.mkdirSync(outDir, { recursive: true });
  const rows = groups.flatMap((g) => g.rows);
  const base = `${prefix}-${stamp}`;
  const files = {
    md: path.join(outDir, `${base}.md`),
    csv: path.join(outDir, `${base}.csv`),
    jsonl: path.join(outDir, `${base}.jsonl`),
  };
  fs.writeFileSync(files.md, toMarkdown({ name, fetchedAt, groups, failures }), 'utf8');
  fs.writeFileSync(files.csv, toCsv(rows), 'utf8');
  fs.writeFileSync(files.jsonl, toJsonl(rows, failures), 'utf8');
  return files;
}