// 平台注册表 + 统一调度：CLI（checkin.mjs）和图形界面（lib/ui.mjs）共用
import { runDoubao } from './doubao.mjs'
import { runWorkbuddy } from './workbuddy.mjs'
import { runMinimax } from './minimax.mjs'
import { runQwenwork } from './qwenwork.mjs'
import { extraPlatforms } from './extra.mjs'

export const PLATFORMS = [
  { id: 'doubao', aliases: ['doubao', '豆包'], run: runDoubao },
  { id: 'workbuddy', aliases: ['workbuddy', 'wb', 'workbuddy.cn'], run: runWorkbuddy },
  { id: 'minimax', aliases: ['minimax', 'mm', 'mcode'], run: runMinimax },
  { id: 'qwenwork', aliases: ['qwenwork', 'qw', '千问办公', '千问', 'qwenwork.ai', 'qwenwork.cn'], run: runQwenwork },
  ...extraPlatforms(),
]

export function platformById(id) {
  return PLATFORMS.find((p) => p.id === id) || null
}

/** 按命令行传入的名字（id 或别名）找平台，找不到返回 null */
export function platformByName(name) {
  const key = String(name || '').toLowerCase()
  return PLATFORMS.find((p) => p.aliases.includes(key)) || null
}

/**
 * 依次跑指定平台。
 * 返回 { results, ran, skipped }：ran = 检测到并实际跑了的；skipped = 本机没登录、自动跳过的。
 */
export async function runPlatforms(ids, { dryRun = false, log = () => {} } = {}) {
  const results = []
  for (const id of ids) {
    const p = platformById(id)
    if (!p) continue
    results.push(await p.run({ dryRun, log }))
  }
  return {
    results,
    ran: results.filter((r) => r.outcome !== 'skip'),
    skipped: results.filter((r) => r.outcome === 'skip'),
  }
}

/** 一行日志用的汇总文本（CLI 和 GUI 共用） */
export function formatSummary(ran, skipped = []) {
  const line = ran.map((r) => {
    const mark = r.ok ? (r.outcome === 'claimed' ? '✔' : '·') : '✘'
    return `${mark} ${r.name}：${r.message}`
  }).join(' | ')
  const skipNote = skipped.length ? `（未检测到、已跳过：${skipped.map((r) => r.name).join('、')}）` : ''
  return `${line || '没有已登录的平台'}${skipNote}`
}