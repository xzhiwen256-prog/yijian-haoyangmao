// 公共小工具：子进程、时间、状态文件
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import * as sea from 'node:sea'

/** 是否运行在打包后的单文件 exe（Node SEA）里 */
export const IS_SEA = (() => { try { return Boolean(sea.isSea?.()) } catch { return false } })()

/** 项目根目录：exe 模式 = exe 所在目录；脚本模式 = checkin.mjs 所在目录 */
export const ROOT = (() => {
  const fromEnv = (process.env.CHECKIN_ROOT || '').trim()
  if (fromEnv) return path.resolve(fromEnv)
  if (IS_SEA) return path.dirname(process.execPath)
  const entry = process.argv[1] ? path.resolve(process.argv[1]) : ''
  if (entry && /\.m?js$/i.test(entry)) return path.dirname(entry)
  return process.cwd()
})()
export const BEIJING_TZ = 'Asia/Shanghai'

/** 北京时间的 YYYY-MM-DD */
export function beijingDayKey(ms = Date.now()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BEIJING_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(ms))
}

/** 本地时间（按本机时区）字符串，写日志用 */
export function localStamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

/** 跑一个子进程，可选往 stdin 写入内容；返回 { code, stdout, stderr } */
export function runProcess(exe, args, { input, env, timeoutMs = 30_000, cwd } = {}) {
  return new Promise((resolve) => {
    let child
    try {
      child = spawn(exe, args, {
        cwd,
        env: env || process.env,
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      })
    } catch (error) {
      resolve({ code: -1, stdout: '', stderr: String(error?.message || error) })
      return
    }
    let stdout = ''
    let stderr = ''
    let done = false
    const finish = (code) => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve({ code, stdout, stderr })
    }
    const timer = setTimeout(() => {
      try { child.kill() } catch { /* ignore */ }
      finish(-2)
    }, timeoutMs)
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (d) => { if (stdout.length < 4 * 1024 * 1024) stdout += d })
    child.stderr.on('data', (d) => { if (stderr.length < 1024 * 1024) stderr += d })
    child.on('error', (e) => { stderr += String(e?.message || e); finish(-1) })
    child.on('close', (code) => finish(code ?? -1))
    if (input !== undefined) child.stdin.end(input)
    else child.stdin.end()
  })
}

/** Windows DPAPI（当前用户）解密：输入 base64，返回明文 Buffer */
export async function dpapiUnprotect(base64) {
  const script = 'Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String($env:CHECKIN_DPAPI_B64); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Unprotect($b,$null,\'CurrentUser\'))'
  const r = await runProcess('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    env: { ...process.env, CHECKIN_DPAPI_B64: base64 },
    timeoutMs: 30_000,
  })
  if (r.code !== 0 || !r.stdout.trim()) throw new Error(`DPAPI 解密失败：${(r.stderr || '').trim().slice(0, 200) || `退出码 ${r.code}`}`)
  return Buffer.from(r.stdout.trim(), 'base64')
}

/** 简单持久化状态（data/state.json） */
const STATE_FILE = path.join(ROOT, 'data', 'state.json')

export function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) } catch { return {} }
}

export function saveState(patch) {
  const state = { ...loadState(), ...patch }
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true })
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2) + '\n')
  return state
}

/** 把接口响应里可能被 data/result 包起来的字段挖出来 */
export function dig(obj, key, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 3) return undefined
  if (obj[key] !== undefined && obj[key] !== null) return obj[key]
  for (const k of ['data', 'result', 'resp', 'response']) {
    if (obj[k] && typeof obj[k] === 'object') {
      const v = dig(obj[k], key, depth + 1)
      if (v !== undefined && v !== null) return v
    }
  }
  return undefined
}

/** 截短错误信息，避免把整段 HTML 打出来 */
export function short(text, n = 160) {
  return String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, n)
}