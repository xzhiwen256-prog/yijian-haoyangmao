// 图形界面（本地 HTTP 服务 + Edge 应用窗口）：node checkin.mjs --ui 或直接双击 一键签到.exe
import http from 'node:http'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { IS_SEA, ROOT, beijingDayKey, localStamp, short } from './common.mjs'
import { PLATFORMS, runPlatforms, formatSummary } from './runner.mjs'
import { installTask, uninstallTask, taskStatus } from './task.mjs'
import { PAGE_HTML } from './ui-page.mjs'

const LOG_DIR = path.join(ROOT, 'logs')
const LOG_FILE = path.join(LOG_DIR, 'checkin.log')
const DATA_DIR = path.join(ROOT, 'data')

let lastRun = null
let busy = false
let pageHits = 0
let keepAlive = false
let lastSeen = Date.now()
let byeAt = 0
let serverRef = null
let watchdog = null
let closing = false

function appendLog(line) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true })
    fs.appendFileSync(LOG_FILE, line + '\n', 'utf8')
  } catch { /* 日志写不进去不影响签到结果 */ }
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = ''
    req.on('data', (c) => { if (raw.length < 65536) raw += c })
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}) } catch { resolve({}) }
    })
    req.on('error', () => resolve({}))
  })
}

async function handleRun(res, body) {
  if (busy) return sendJson(res, 409, { error: 'busy' })
  busy = true
  try {
    const dryRun = Boolean(body && body.dryRun)
    const ids = PLATFORMS.map((p) => p.id)
    const { ran, skipped } = await runPlatforms(ids, { dryRun, log: () => {} })
    const tag = dryRun ? '查询' : '签到'
    appendLog(`[${localStamp()}] [${tag}] ${formatSummary(ran, skipped)}`)
    lastRun = { day: beijingDayKey(), at: localStamp(), dryRun, ran, skipped }
    sendJson(res, 200, lastRun)
  } catch (error) {
    sendJson(res, 500, { error: short(error?.message || error, 200) })
  } finally {
    busy = false
  }
}

function tailLogs(maxLines = 200) {
  try {
    const text = fs.readFileSync(LOG_FILE, 'utf8')
    const lines = text.split(/\r?\n/).filter(Boolean)
    return lines.slice(-maxLines).join('\n')
  } catch {
    return ''
  }
}

async function handleRequest(req, res) {
  const url = new URL(req.url, 'http://127.0.0.1')
  const p = url.pathname
  // 只统计「页面文档」的请求：界面有没有真的打开，要看这个，
  // 而不是看浏览器进程起没起来（被限制的进程会空跑一个窗口，页面永远加载不出来）
  if (p === '/' || p === '/index.html') pageHits += 1
  if (p !== '/api/bye') lastSeen = Date.now()

  if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(PAGE_HTML)
    return
  }
  if (req.method === 'GET' && p === '/api/state') {
    let task = { installed: false, time: '09:05' }
    try { task = await taskStatus() } catch { /* 查询失败按未开启处理 */ }
    return sendJson(res, 200, { today: beijingDayKey(), lastRun, task })
  }
  if (req.method === 'POST' && p === '/api/run') {
    const body = await readBody(req)
    return handleRun(res, body)
  }
  if (req.method === 'POST' && p === '/api/ping') {
    lastSeen = Date.now(); byeAt = 0
    return sendJson(res, 200, { ok: true })
  }
  if (req.method === 'POST' && p === '/api/bye') {
    byeAt = Date.now()
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end('{"ok":true}')
    return
  }
  if (req.method === 'GET' && p === '/api/logs') {
    return sendJson(res, 200, { text: tailLogs(200) })
  }
  if (req.method === 'POST' && p === '/api/task') {
    const body = await readBody(req)
    try {
      if (body && body.enabled) {
        await installTask(body.time || '09:05')
      } else {
        await uninstallTask()
      }
      const st = await taskStatus().catch(() => ({ installed: Boolean(body?.enabled), time: body?.time || '09:05' }))
      return sendJson(res, 200, st)
    } catch (error) {
      return sendJson(res, 500, { error: short(error?.message || error, 200) })
    }
  }
  if (req.method === 'POST' && p === '/api/open') {
    const body = await readBody(req)
    const dir = body && body.target === 'logs' ? LOG_DIR : DATA_DIR
    try {
      fs.mkdirSync(dir, { recursive: true })
      spawn('explorer.exe', [dir], { detached: true, stdio: 'ignore', windowsHide: false }).unref()
      return sendJson(res, 200, { ok: true })
    } catch (error) {
      return sendJson(res, 500, { error: short(error?.message || error, 200) })
    }
  }
  if (req.method === 'POST' && p === '/api/quit') {
    sendJson(res, 200, { ok: true })
    setTimeout(shutdown, 120)
    return
  }
  sendJson(res, 404, { error: 'not found' })
}

/**
 * 找能当「应用窗口」用的浏览器。
 * Chromium 内核（Edge / Chrome / Brave）都支持 --app=，效果是没有地址栏、看着像个桌面软件。
 * 之前这里只找 Edge：Edge 一旦被卸载，界面就再也打不开，而且不报任何错。
 */
function findBrowsers() {
  const pf86 = process.env['ProgramFiles(x86)'] || path.join('C:', 'Program Files (x86)')
  const pf = process.env.ProgramFiles || path.join('C:', 'Program Files')
  const local = process.env.LOCALAPPDATA || ''
  const roots = [pf86, pf, local].filter(Boolean)
  const out = []
  const seen = new Set()
  const add = (exe, name) => {
    if (!exe || seen.has(exe)) return
    seen.add(exe)
    try { if (fs.existsSync(exe)) out.push({ exe, name }) } catch { /* 读不到就当没有 */ }
  }
  for (const r of roots) add(path.join(r, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), 'Edge')
  for (const r of roots) add(path.join(r, 'Google', 'Chrome', 'Application', 'chrome.exe'), 'Chrome')
  for (const r of roots) add(path.join(r, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'), 'Brave')
  return out
}

/**
 * 起一个外部进程，等它真的起来了才算成功。
 * 注意：spawn 遇到「文件不存在」不会同步抛错，而是异步抛 'error' 事件；
 * 不监听就会静默失败——这正是「双击没反应、也不报错」的根因。
 */
function launch(exe, args, { timeoutMs = 5000 } = {}) {
  return new Promise((resolve) => {
    let child
    try {
      child = spawn(exe, args, { detached: true, stdio: 'ignore' })
    } catch (error) {
      resolve({ ok: false, why: 'spawn 抛错: ' + (error?.message || error), pid: 0 })
      return
    }
    let settled = false
    let why = ''
    const finish = (ok) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (ok) { try { child.unref() } catch { /* ignore */ } }
      resolve({ ok, why, pid: child.pid })
    }
    const timer = setTimeout(() => finish(false), timeoutMs)
    child.once('spawn', () => finish(true))
    child.once('error', (error) => { why = 'error 事件: ' + (error?.code || error?.message || error); finish(false) })
  })
}

/** 杀掉拉起来却没加载出页面的浏览器进程树，避免留下一堆空白窗口 */
function killTree(pid) {
  if (!pid) return
  try {
    spawn('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
  } catch { /* 杀不掉就算了 */ }
}

/** 等页面真的被请求到（说明浏览器确实把界面打开了） */
function waitForHit(timeoutMs = 7000) {
  const start = pageHits
  return new Promise((resolve) => {
    let done = false
    const finish = (ok) => { if (done) return; done = true; clearInterval(poll); clearTimeout(deadline); resolve(ok) }
    const poll = setInterval(() => { if (pageHits > start) finish(true) }, 200)
    const deadline = setTimeout(() => finish(pageHits > start), timeoutMs)
  })
}

/** 实在打不开界面：弹个系统对话框把网址给用户，让其手动打开 */
function showUrlFallback(url) {
  keepAlive = true
  try {
    spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.MessageBox]::Show('自动打开界面失败。\\r\\n\\r\\n办法一：把这个网址复制到浏览器打开：' + $env:CHECKIN_UI_URL + '\\r\\n\\r\\n办法二：改用同目录下的「一键签到.cmd」双击打开界面。', '每日签到 · 一键薅羊毛')",
    ], { detached: true, stdio: 'ignore', env: { ...process.env, CHECKIN_UI_URL: url } })
  } catch { /* 弹不出来就算了，日志里有网址 */ }
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true })
    fs.appendFileSync(path.join(LOG_DIR, 'ui-open.log'), `[${localStamp()}] 界面未自动打开，请手动访问：${url}\n`, 'utf8')
  } catch { /* ignore */ }
}

/**
 * 打开界面窗口。
 *
 * 成功判据是「页面真的被请求到了」，不是「进程起没起来」——
 * 被系统限制写入权限的进程拉起的浏览器会空跑一个窗口（退出码 21），页面永远加载不出来。
 *
 * 完整性级别这条坑的来龙去脉（血泪教训，勿删）：
 *   文件的 NTFS 强制标签（Mandatory Label）会封顶子进程的完整性级别。
 *   在沙箱环境里构建出来的 exe 会被打上「低完整性级别（Low）」标签，
 *   双击后这个进程连同它拉起的浏览器全是 Low：写不了系统临时目录和用户目录，
 *   浏览器也就连不上 127.0.0.1 上的本机服务 —— 表现就是「双击了，但一个窗口都没有」。
 *   同目录下的 .cmd 不受影响：双击 .cmd 是由系统的 cmd.exe 去跑脚本，
 *   cmd.exe 自身的标签是 Medium，脚本文件的标签不会封顶它。
 *   修复：build/build.mjs 构建完会把产物的标签复位成 Medium。
 */
async function openWindow(url) {
  const diag = [`url=${url}`, `sea=${IS_SEA}`]
  const profileDir = path.join(ROOT, 'data', 'browser-profile')
  let useProfile = false
  try {
    fs.mkdirSync(profileDir, { recursive: true })
    useProfile = true
  } catch {
    useProfile = false
  }

  // 第一步：Chromium 内核的「应用窗口」模式（没有地址栏，看着像个桌面软件）
  const browsers = findBrowsers()
  diag.push('候选=' + (browsers.map((b) => b.name).join('/') || '无'))
  for (const b of browsers) {
    const args = [
      '--app=' + url,
      '--window-size=1060,900',
      '--no-first-run',
      '--no-default-browser-check',
      // 关键：系统代理会把 127.0.0.1 也送进代理，页面永远加载不出来（窗口一片空白）
      '--no-proxy-server',
      '--proxy-bypass-list=<-loopback>',
    ]
    if (useProfile) args.push('--user-data-dir=' + profileDir)
    const r = await launch(b.exe, args)
    diag.push(b.name + '=' + (r.ok ? 'ok' : 'fail(' + r.why + ')'))
    if (!r.ok) continue
    const hit = await waitForHit(8000)
    diag.push(b.name + '-hit=' + hit)
    if (hit) { writeOpenDiag(diag); return b.name.toLowerCase() }
    killTree(r.pid)
  }

  // 第二步：交给系统的默认浏览器（普通标签页，没有应用窗口好看，但只要能打开就行）
  for (const [exe, args, label] of [
    ['rundll32.exe', ['url.dll,FileProtocolHandler', url], 'rundll32'],
    ['explorer.exe', [url], 'explorer'],
    ['cmd.exe', ['/c', 'start', '', url], 'cmd-start'],
  ]) {
    const r = await launch(exe, args)
    diag.push(label + '=' + (r.ok ? 'ok' : 'fail(' + r.why + ')'))
    if (!r.ok) continue
    const hit = await waitForHit(8000)
    diag.push(label + '-hit=' + hit)
    if (hit) { writeOpenDiag(diag); return label }
  }

  writeOpenDiag(diag)
  showUrlFallback(url)
  return 'none'
}

/** 记录「界面为什么没打开」的诊断信息，排查时直接看这个文件 */
function writeOpenDiag(lines) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true })
    fs.appendFileSync(path.join(LOG_DIR, 'ui-open.log'), `[${localStamp()}] ${lines.join(' | ')}\n`, 'utf8')
  } catch { /* 写不进去就算了 */ }
}

function shutdown() {
  if (closing) return
  closing = true
  clearInterval(watchdog)
  try { serverRef && serverRef.close() } catch { /* ignore */ }
  setTimeout(() => process.exit(0), 80).unref?.()
}

/**
 * 启动图形界面：本地服务 + 打开窗口，窗口关掉（心跳停止）后自动退出。
 * @returns {Promise<void>} 进程退出前一直不 resolve
 */
export async function runUi({ open = true, log = () => {} } = {}) {
  fs.mkdirSync(LOG_DIR, { recursive: true })
  fs.mkdirSync(DATA_DIR, { recursive: true })

  const server = http.createServer((req, res) => {
    handleRequest(req, res).catch((error) => {
      try { sendJson(res, 500, { error: short(error?.message || error, 200) }) } catch { /* ignore */ }
    })
  })
  serverRef = server

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const { port } = server.address()
  const url = `http://127.0.0.1:${port}/`
  lastSeen = Date.now()
  byeAt = 0

  watchdog = setInterval(() => {
    const now = Date.now()
    // 窗口关了：页面发过 bye 后 3 秒内没再回来，或 70 秒没有任何心跳
    if (byeAt && now - byeAt > 3000 && now - lastSeen > 3000) shutdown()
    else if (!keepAlive && now - lastSeen > 70_000) shutdown()
  }, 1000)

  if (open) {
    const how = await openWindow(url)
    log(how === 'none'
      ? `没能找到可用的浏览器，请手动把这个网址复制到浏览器打开：${url}`
      : `图形界面已打开：${url}`)
  } else {
    log(url)
  }

  await new Promise((resolve) => server.on('close', resolve))
}