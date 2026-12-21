// 图形界面（本地 HTTP 服务 + Edge 应用窗口）：node checkin.mjs --ui 或直接双击 一键签到.exe
import http from 'node:http'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, beijingDayKey, localStamp, short } from './common.mjs'
import { PLATFORMS, runPlatforms, formatSummary } from './runner.mjs'
import { installTask, uninstallTask, taskStatus } from './task.mjs'
import { PAGE_HTML } from './ui-page.mjs'

const LOG_DIR = path.join(ROOT, 'logs')
const LOG_FILE = path.join(LOG_DIR, 'checkin.log')
const DATA_DIR = path.join(ROOT, 'data')

let lastRun = null
let busy = false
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

function findEdge() {
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)'
  const pf = process.env.ProgramFiles || 'C:\\Program Files'
  const local = process.env.LOCALAPPDATA || ''
  const candidates = [
    path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    local ? path.join(local, 'Microsoft', 'Edge', 'Application', 'msedge.exe') : '',
  ].filter(Boolean)
  return candidates.find((c) => { try { return fs.existsSync(c) } catch { return false } }) || ''
}

/** 用 Edge 的「应用窗口」模式打开（没有地址栏，看着就是个桌面软件）；没有 Edge 就退回默认浏览器 */
function openWindow(url) {
  const edge = findEdge()
  if (edge) {
    try {
      const child = spawn(edge, ['--app=' + url, '--window-size=1060,900'], { detached: true, stdio: 'ignore' })
      child.unref()
      return 'edge'
    } catch { /* 退回默认浏览器 */ }
  }
  try {
    const child = spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true })
    child.unref()
    return 'browser'
  } catch {
    return 'none'
  }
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
    else if (now - lastSeen > 70_000) shutdown()
  }, 1000)

  if (open) {
    openWindow(url)
    log(`图形界面已打开：${url}`)
  } else {
    log(url)
  }

  await new Promise((resolve) => server.on('close', resolve))
}