/**
 * 字段归一化：把各站不同的字段名压成统一的行结构。
 *
 * 不做跨平台的数值换算（各站「热度」口径不同，换算等于造假），
 * 只保留原字段名和原值，热度列按平台分组展示。
 */

export function formatNumber(n) {
  if (n === null || n === undefined || n === '') return '';
  const num = typeof n === 'number' ? n : Number(String(n).replace(/[^\d.]/g, ''));
  if (!Number.isFinite(num)) return String(n);
  if (Math.abs(num) >= 1e8) return `${(num / 1e8).toFixed(1)}亿`;
  if (Math.abs(num) >= 1e4) return `${(num / 1e4).toFixed(1)}万`;
  return String(Math.round(num));
}

function pick(row, key) {
  if (!key) return '';
  const v = row[key];
  if (v === null || v === undefined) return '';
  return v;
}

/**
 * @param {object} source  工作流配置里的 source
 * @param {object} row      原始返回行
 * @param {string} fetchedAt
 */
export function normalizeRow(source, row, fetchedAt) {
  const f = source.fields || {};
  const metricRaw = pick(row, f.metric);
  return {
    platform: source.platform,
    source: source.id,
    tier: source.tier,
    rank: pick(row, 'rank'),
    title: String(pick(row, f.title) || '').trim(),
    metric_name: f.metricName || '',
    metric_value: metricRaw,
    metric_text: f.metric ? formatNumber(metricRaw) : '',
    extra: String(pick(row, f.extra) || '').trim(),
    url: String(pick(row, f.url) || '').trim(),
    fetched_at: fetchedAt,
    raw: row,
  };
}

export function normalizeRows(source, rows, fetchedAt) {
  if (!Array.isArray(rows)) return [];
  return rows
    .map((r) => normalizeRow(source, r, fetchedAt))
    .filter((r) => r.title !== '');
}