#!/usr/bin/env node
// 一键领取：豆包 / WorkBuddy / MiniMax Code / 千问办公 每日登录赠送额度（签到积分）
// 另外会自动检测本机是否登录了 Trae、百度 DuMate、WPS 灵犀、AStudio、有道 LobsterAI、Qoder、
// 华为 CodeArts、商汤小浣熊、天翼 AI、OfficeAce —— 装了并登录过就顺手一起签，没装就跳过。
//
// 用法（脚本模式）：
//   node checkin.mjs                 所有平台都领（没登录的自动跳过）
//   node checkin.mjs doubao          只领豆包（也可以写 trae / qoder / 灵犀 …）
//   node checkin.mjs --status        只查今天签没签、可领多少，不实际领取
//   node checkin.mjs --json          输出 JSON
//   node checkin.mjs --silent        静默运行（不打印，只写日志；给定时任务用）
//   node checkin.mjs --ui            打开图形界面（打包后的 一键签到.exe 双击就是它）
//   node checkin.mjs --install-task [09:05]   安装（或更新）每天自动运行的计划任务
//   node checkin.mjs --uninstall-task         删除计划任务
//
// 打包后的 一键签到.exe：
//   双击（不带参数）= 打开图形界面；带 --silent / --status 等参数 = 和脚本模式一样跑命令行

import fs from 'node:fs'
import path from 'node:path'
import { IS_SEA, ROOT, localStamp } from './lib/common.mjs'
import { PLATFORMS, platformByName, runPlatforms, formatSummary } from './lib/runner.mjs'
import { TASK_NAME, installTask, uninstallTask } from './lib/task.mjs'
import { runUi } from './lib/ui.mjs'

const LOG_DIR = path.join(ROOT, 'logs')
const LOG_FILE = path.join(LOG_DIR, 'checkin.log')

function parseArgs(argv) {
  const opts = { platforms: [], explicit: false, dryRun: false, json: false, silent: false, ui: false, noOpen: false, installTask: null, uninstallTask: false, help: false }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--status' || a === '--dry-run' || a === '-n') opts.dryRun = true
    else if (a === '--json') opts.json = true
    else if (a === '--silent') opts.silent = true
    else if (a === '--ui') opts.ui = true
    else if (a === '--no-open') opts.noOpen = true
    else if (a === '--help' || a === '-h' || a === '/?') opts.help = true
    else if (a === '--install-task') {
      const next = argv[i + 1]
      if (next && /^\d{1,2}:\d{2}$/.test(next)) { opts.installTask = next; i += 1 } else opts.installTask = '09:05'
    } else if (a === '--uninstall-task') opts.uninstallTask = true
    else if (!a.startsWith('-')) {
      const hit = platformByName(a)
      if (!hit) { console.error(`不认识的平台：${a}（可选：${PLATFORMS.map((p) => p.id).join(' / ')}）`); process.exit(2) }
      if (!opts.platforms.includes(hit.id)) opts.platforms.push(hit.id)
      opts.explicit = true
    } else {
      console.error(`不认识的参数：${a}`); process.exit(2)
    }
  }
  if (!opts.platforms.length) opts.platforms = PLATFORMS.map((p) => p.id)
  return opts
}

function printHelp() {
  console.log(`一键领取每日赠送额度

内置平台（读本机客户端登录态，直接调官方签到接口）：
  doubao（豆包）  workbuddy（WorkBuddy）  minimax（MiniMax Code）
  qwenwork（千问办公，国际版 qwenwork.ai 每天 200 每日刷新积分；Cookie 读不到时见 README）

自动检测的其它平台（本机装了并登录过对应客户端才会签，没装就自动跳过）：
  trae（Trae CN / SOLO）        dumate（百度 DuMate）      lingxi（WPS 灵犀）
  astudio（讯飞 AStudio）       lobsterai（有道 LobsterAI） qoder（Qoder，Windows 需要 PAT）
  codearts（华为 CodeArts）     xiaohuanxiong（商汤小浣熊） teleagent（天翼 AI）
  officeace（OfficeAce 华为云）

用法：
  node checkin.mjs                     所有平台都领（未登录的自动跳过）
  node checkin.mjs doubao minimax      只领指定平台（可写上面的 id 或中文别名）
  node checkin.mjs --status            只查状态，不实际领取
  node checkin.mjs --json              输出 JSON（方便接通知脚本）
  node checkin.mjs --silent            静默运行，只写日志（logs/checkin.log）
  node checkin.mjs --ui                打开图形界面（一键签到.exe 双击即此模式）
  node checkin.mjs --install-task      安装每天 09:05 自动运行的计划任务
  node checkin.mjs --install-task 08:30  自定义时间
  node checkin.mjs --uninstall-task    删除计划任务

也可以直接双击「一键签到.exe」（图形界面）或「一键签到.cmd」（命令行版）。`)
}

function appendLog(line) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true })
    fs.appendFileSync(LOG_FILE, line + '\n', 'utf8')
  } catch { /* 日志写不进去不影响签到结果 */ }
}

async function main() {
  const rawArgs = process.argv.slice(2)

  // 双击（不带任何参数）→ 图形界面。
  // exe 和 .cmd 都走这条路：单文件 exe 在部分系统上打不开浏览器界面，
  // 那时用「一键签到.cmd」双击同样能开。
  if (rawArgs.length === 0) {
    await runUi({ open: true })
    return 0
  }

  const opts = parseArgs(rawArgs)
  if (opts.help) { printHelp(); return 0 }

  if (opts.ui) {
    await runUi({ open: !opts.noOpen, log: (msg) => console.log(msg) })
    return 0
  }

  if (opts.installTask !== null) {
    const at = await installTask(opts.installTask)
    console.log(`已安装每天 ${at} 自动运行的计划任务（任务名：${TASK_NAME}）`)
    console.log('电脑没开机或没登录时会跳过，开机后当天会补跑一次（StartWhenAvailable）。')
    console.log('删除：加 --uninstall-task 再运行一次')
    return 0
  }
  if (opts.uninstallTask) {
    await uninstallTask()
    console.log(`已删除计划任务 ${TASK_NAME}`)
    return 0
  }

  const log = opts.silent || opts.json ? () => {} : (msg) => console.log(`  ${msg}`)
  const { ran, skipped } = await runPlatforms(opts.platforms, { dryRun: opts.dryRun, log })

  const tag = opts.dryRun ? '查询' : '签到'
  appendLog(`[${localStamp()}] [${tag}] ${formatSummary(ran, skipped)}`)

  if (opts.json) {
    console.log(JSON.stringify({
      time: new Date().toISOString(),
      dryRun: opts.dryRun,
      results: ran,
      skipped: skipped.map((r) => ({ platform: r.platform, name: r.name, reason: r.message })),
    }, null, 2))
  } else if (!opts.silent) {
    console.log(`—— ${localStamp()} ${opts.dryRun ? '每日额度查询' : '每日额度签到'} ——`)
    for (const r of ran) {
      const mark = r.ok ? (r.outcome === 'claimed' ? '✔' : '·') : '✘'
      console.log(`${mark} ${r.name}：${r.message}`)
    }
    if (!ran.length && !opts.explicit) console.log('这台电脑上没有检测到任何已登录的签到客户端。')
    if (skipped.length) console.log(`未检测到登录（已跳过）：${skipped.map((r) => r.name).join('、')}`)
    if (ran.some((r) => r.outcome === 'claimed')) {
      const total = ran.filter((r) => r.ok && r.points).map((r) => `${r.name} +${r.points} ${r.unit}`).join('，')
      if (total) console.log(`今日新到账：${total}`)
    }
  }
  return ran.every((r) => r.ok) ? 0 : 1
}

// 不用 process.exit()：Windows 上子进程句柄还在收尾时强退偶发 libuv 断言崩溃，改为设置退出码让进程自然退出
main().then((code) => { process.exitCode = code }).catch((error) => {
  appendLog(`[${localStamp()}] [异常] ${error?.stack || error}`)
  console.error(`运行失败：${error?.message || error}`)
  process.exitCode = 1
})