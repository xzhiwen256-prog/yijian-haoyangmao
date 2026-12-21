// 其它平台的签到适配：Trae、百度 DuMate、WPS 灵犀、AStudio、有道 LobsterAI、Qoder、
// 华为 CodeArts、商汤小浣熊、天翼 AI、OfficeAce（华为云）
//
// 实现复用开源项目 dsh-checkin-all（MIT License，见 ./vendor/dsh-checkin-all/LICENSE），
// 它每个平台都自带「读本机客户端登录」的逻辑（Trae 读桌面 App / CLI、灵犀读桌面端 Cookies、
// DuMate 读 auth.json、AStudio 读 ~/.acode、LobsterAI 读本地库……）。
//
// 策略：先用 provider.account() 看本机有没有这个平台的登录（纯本地、不联网）。
//   - 没检测到 → 返回 outcome: 'skip'（不算失败，也不打接口），别人的电脑上没装这个 App 就自然跳过
//   - 检测到   → 调 provider.run() 真签 / 干跑
// 如果对方电脑刚好也在 dsh-checkin-all 里手动配置过账号，这里同样能读到并一起签。

import os from 'node:os'
import { createProviders } from './vendor/dsh-checkin-all/lib/providers/index.js'
import { short } from './common.mjs'

/** 想要接入的 dsh-checkin-all provider id，按展示顺序排列 */
export const EXTRA_IDS = [
  'trae',
  'dumate',
  'lingxi',
  'astudio',
  'lobsterai',
  'qoder',
  'codearts',
  'xiaohuanxiong',
  'teleagent',
  'officeace',
]

/** 各平台可用的命令行别名（全部小写） */
const ALIASES = {
  trae: ['trae', 'traecn', 'trae-cn'],
  dumate: ['dumate', '百度搭子', '搭子', 'baidu'],
  lingxi: ['lingxi', '灵犀', 'wps', 'wpslingxi'],
  astudio: ['astudio', '讯飞', '星火', 'iflytek'],
  lobsterai: ['lobsterai', 'lobster', '有道', 'youdao'],
  qoder: ['qoder'],
  codearts: ['codearts', '华为', 'huawei'],
  xiaohuanxiong: ['xiaohuanxiong', 'xhx', '小浣熊', '商汤'],
  teleagent: ['teleagent', '天翼', '天翼ai'],
  officeace: ['officeace', 'officeace华为云'],
}

/** dsh-checkin-all 的 outcome → 我们脚本的 outcome（见 README） */
const OUTCOME_MAP = {
  claimed: 'claimed',
  already_claimed: 'already',
  'dry-run': 'dry',
  no_task: 'no_task',
  not_yet: 'not_yet',
  needs_login: 'auth',
  failed: 'error',
}

function vendorEnv() {
  const home = process.env.USERPROFILE || process.env.HOME || os.homedir()
  const env = { ...process.env }
  if (!env.HOME) env.HOME = home
  if (!env.USERPROFILE) env.USERPROFILE = home
  return env
}

const registry = createProviders({ log: () => {}, config: async () => ({}), env: vendorEnv() })

function makeExtraPlatform(provider) {
  const base = { platform: provider.id, name: provider.name, unit: provider.unit || '积分' }

  async function run({ dryRun = false, log = () => {} } = {}) {
    // 1) 本地检测：这个平台在这台电脑上有没有已登录的账号
    let acc
    try {
      acc = await provider.account()
    } catch (error) {
      acc = { loggedIn: false, detail: short(error?.message || error, 120) }
    }
    if (!acc || !acc.loggedIn) {
      return {
        ...base,
        ok: true,
        outcome: 'skip',
        points: 0,
        message: short(acc?.detail || acc?.label || '未检测到本机登录', 120),
      }
    }
    log(`[${provider.name}] 检测到登录：${short(acc.detail || acc.label || '已登录', 80)}`)

    // 2) 已登录：调用它的签到 / 查询
    try {
      const r = await provider.run({ trigger: 'auto', dryRun })
      const outcome = OUTCOME_MAP[r?.outcome] || (r?.ok ? 'claimed' : 'error')
      const ok = outcome === 'dry' || outcome === 'no_task' ? true : Boolean(r?.ok)
      return {
        ...base,
        ok,
        outcome,
        points: Number(r?.points) || 0,
        message: short(r?.message || (ok ? '完成' : '失败'), 200),
      }
    } catch (error) {
      return {
        ...base,
        ok: false,
        outcome: 'error',
        points: 0,
        message: short(error?.message || error, 140),
      }
    }
  }

  return {
    id: provider.id,
    aliases: [provider.id, ...(ALIASES[provider.id] || [])],
    extra: true,
    run,
  }
}

/** 给 checkin.mjs 用的平台列表（与内置的 doubao / workbuddy / minimax 同一套接口） */
export function extraPlatforms() {
  const out = []
  for (const id of EXTRA_IDS) {
    const provider = registry.get(id)
    if (provider) out.push(makeExtraPlatform(provider))
  }
  return out
}