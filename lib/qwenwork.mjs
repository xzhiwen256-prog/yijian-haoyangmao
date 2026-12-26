// 千问办公（QwenWork）每日积分查询 / 到账确认
//
// 两个站点，同一套账号接口，只是域名不同：
//   - 国际版 https://qwenwork.ai：Free 等个人套餐每天送 200「每日刷新积分」（每日登录赠送，当日有效）
//   - 国内版 https://qwenwork.cn：2026-11-01 起个人版已取消每日登录赠分（每日刷新积分 = 0），
//     只有注册赠 300 和每月 1 日自动赠 100 —— 所以国内版只做已登录后的余额展示，不产生「新到账」
//
// 网页端自己是同源 Cookie 会话（axios withCredentials），接口：
//   GET /biz/user/v1/auth/me   校验登录（401 => 登录失效）
//   GET /user/info             用户信息（打开页面时就会拉一次）
//   GET /user/wallets          钱包：data.daily_credits.total_balance / monthly_credits / longterm_credits
// 没有手动签到 / 领取按钮：每日积分是服务端按天刷新到钱包里的，脚本做的是「登录态请求一次 + 读钱包确认到账」。
//
// 凭据（按优先级）：
//   1. 环境变量 QWENWORK_COOKIE，或 data/qwenwork-cookie.txt
//      （支持整段粘贴浏览器 DevTools 的「Copy as cURL」，脚本会自动抠出 Cookie: 那一行）
//   2. 本机 Chromium 系浏览器 / 千问办公客户端的 Cookies 库（Chrome、Edge、Brave、千问办公桌面端……）
//      Windows 下 v10/v11 用 Local State 的 DPAPI 密钥解开；新版 Chrome 的 v20（应用绑定加密）读不了，
//      会在提示里让用户改用手动粘贴；正在运行、库被独占锁住的（常见于 Edge）跳过并记下原因。

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ROOT, beijingDayKey, dpapiUnprotect, loadState, saveState, short } from './common.mjs'
import { decryptCookie } from './vendor/dsh-checkin-all/lib/providers/browser-cookies.js'

const TIMEOUT_MS = 20_000
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36'
const MANUAL_FILE = path.join(ROOT, 'data', 'qwenwork-cookie.txt')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const REGIONS = {
  ai: { origin: 'https://qwenwork.ai', name: '千问办公（国际版）', dailyExpected: 200 },
  cn: { origin: 'https://qwenwork.cn', name: '千问办公（国内版）', dailyExpected: 0 },
}
const REGION_ORDER = ['ai', 'cn']

// ───────────────────────── Cookie 文本解析（手动粘贴用） ─────────────────────────

/** 把 name=value 列表拼成 Cookie 请求头（去重，后出现的覆盖先出现的） */
function buildCookie(pairs) {
  const map = new Map()
  for (const [rawName, rawValue] of pairs) {
    const name = String(rawName ?? '').trim()
    if (!name || /[\s;=]/.test(name)) continue
    let value = String(rawValue ?? '').trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    map.delete(name)
    map.set(name, value)
  }
  return [...map].map(([n, v]) => `${n}=${v}`).join('; ')
}

function parseCookiePairs(text) {
  const pairs = []
  for (const part of String(text).split(';')) {
    const piece = part.trim()
    if (!piece) continue
    const eq = piece.indexOf('=')
    if (eq <= 0) continue
    const name = piece.slice(0, eq).trim()
    const value = piece.slice(eq + 1).trim()
    if (!name || name.startsWith('$')) continue
    pairs.push([name, value])
  }
  return pairs
}

/**
 * 解析用户粘贴的内容，返回可以直接放进 Cookie 头的字符串；解析不出来返回 ''。
 * 支持：原始 Cookie 字符串 / "Cookie: ..." 行 / 浏览器「Copy as cURL」整段 / JSON 数组[{name,value}] / 简单 JSON 对象
 */
export function parseManualCookie(raw) {
  let text = String(raw ?? '').replace(/^\uFEFF/, '').trim()
  if (!text) return ''

  // 1) JSON 导出（Cookie-Editor 之类的扩展，或 {"a":"b"}）
  if (text.startsWith('[') || text.startsWith('{')) {
    try {
      const j = JSON.parse(text)
      const list = Array.isArray(j) ? j : (Array.isArray(j?.cookies) ? j.cookies : null)
      if (list) {
        const cookie = buildCookie(list.filter((c) => c && c.name).map((c) => [c.name, c.value]))
        if (cookie) return cookie
      } else if (j && typeof j === 'object') {
        const cookie = buildCookie(Object.entries(j).filter(([, v]) => typeof v === 'string'))
        if (cookie) return cookie
      }
    } catch { /* 不是 JSON，按文本继续 */ }
  }

  // 2) cURL：-H 'cookie: a=b; c=d' / --header "Cookie: ..." / -b '...' / --cookie '...'
  const header = text.match(/(?:-H|--header)\s+(['"])cookie:\s*([\s\S]*?)\1/i)
  if (header) text = header[2]
  else {
    const flag = text.match(/(?:^|\s)(?:-b|--cookie)\s+(['"])([\s\S]*?)\1/i)
    if (flag) text = flag[2]
  }

  // 3) 普通的 "Cookie: ..." 行
  const line = text.match(/^\s*cookie\s*:\s*(.+)$/im)
  if (line) text = line[1]
  if (/^curl\s/i.test(text)) return ''

  text = text.replace(/[\r\n]+/g, ' ').trim()
  return buildCookie(parseCookiePairs(text))
}

function readManualCookie() {
  const env = String(process.env.QWENWORK_COOKIE || '').trim()
  if (env) {
    const cookie = parseManualCookie(env)
    if (cookie) return { cookie, label: '环境变量 QWENWORK_COOKIE' }
  }
  try {
    const raw = fs.readFileSync(MANUAL_FILE, 'utf8')
    const cookie = parseManualCookie(raw)
    if (cookie) return { cookie, label: 'data/qwenwork-cookie.txt' }
    if (raw.trim()) return { cookie: '', label: 'data/qwenwork-cookie.txt', bad: true }
  } catch { /* 没有手动文件 */ }
  return null
}

// ───────────────────────── 本机 Cookie 库读取（Windows Chromium 系） ─────────────────────────

const exists = (p) => { try { fs.accessSync(p); return true } catch { return false } }
const aliveRow = (r, now = Date.now()) => {
  const ms = r.expires_utc ? r.expires_utc - 11_644_473_600_000 : 0
  return !ms || ms > now
}

/** 列出本机可能的 Chromium Cookie 库根目录：常见浏览器 + 千问办公桌面端（Electron / WebView2） */
function chromiumRoots() {
  if (process.platform !== 'win32') return []
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
  const roaming = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')
  const out = []
  const seen = new Set()
  const add = (label, root, kind) => {
    const key = path.resolve(root).toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    if (exists(root)) out.push({ label, root, kind })
  }

  // 常见浏览器
  add('Chrome', path.join(local, 'Google', 'Chrome', 'User Data'), 'browser')
  add('Edge', path.join(local, 'Microsoft', 'Edge', 'User Data'), 'browser')
  add('Brave', path.join(local, 'BraveSoftware', 'Brave-Browser', 'User Data'), 'browser')
  add('Chromium', path.join(local, 'Chromium', 'User Data'), 'browser')

  // 千问办公客户端常见目录（不同版本可能叫 QwenWork / qwenworkcn / 千问办公）
  const names = ['QwenWork', 'qwenwork', 'QwenWork CN', 'qwenworkcn', '千问办公']
  for (const base of [local, roaming]) {
    for (const name of names) add(`千问办公客户端（${name}）`, path.join(base, name), 'app')
  }
  // 再扫一遍顶层目录里名字带 qwen / 千问 的（安装路径改名也能认出来）
  for (const base of [local, roaming, path.join(local, 'Programs')]) {
    let entries = []
    try { entries = fs.readdirSync(base, { withFileTypes: true }) } catch { continue }
    for (const e of entries) {
      if (!e.isDirectory()) continue
      if (!/qwen\s*work|qwenwork|千问/i.test(e.name)) continue
      add(`千问办公客户端（${e.name}）`, path.join(base, e.name), 'app')
    }
  }
  return out
}

function browserProfiles(root) {
  let names = []
  try { names = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name) } catch { return [] }
  return names.filter((n) => n === 'Default' || n === 'Guest Profile' || /^Profile \d+$/.test(n)).sort()
}

const SKIP_DIR = /^(cache|code cache|gpucache|dawncache|dawn webgpu cache|shadercache|grshadercache|blob_storage|local storage|session storage|indexeddb|service worker|extensions|crashpad|logs|tmp|temp|node_modules)$/i

/** 桌面端目录里递归找名为 Cookies 的库（最多 4 层，跳过缓存目录） */
function findCookieFilesDeep(dir, depth = 0, out = []) {
  if (depth > 4) return out
  let entries = []
  try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return out }
  for (const e of entries) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (SKIP_DIR.test(e.name)) continue
      findCookieFilesDeep(full, depth + 1, out)
    } else if (e.isFile() && e.name === 'Cookies') {
      out.push(full)
    }
  }
  return out
}

/** 枚举一个根目录下的所有 Cookie 库文件 [{ file, label }] */
function cookieDbsOf(store) {
  const out = []
  if (store.kind === 'browser') {
    for (const profile of browserProfiles(store.root)) {
      for (const rel of [['Network', 'Cookies'], ['Cookies']]) {
        const file = path.join(store.root, profile, ...rel)
        if (exists(file)) {
          const label = profile === 'Default' ? store.label : `${store.label}（${profile}）`
          out.push({ file, label, root: store.root, storeLabel: store.label })
          break
        }
      }
    }
    return out
  }
  for (const file of findCookieFilesDeep(store.root)) {
    const rel = path.relative(store.root, path.dirname(file))
    out.push({ file, label: rel ? `${store.label}·${rel}` : store.label, root: store.root, storeLabel: store.label })
  }
  return out
}

/** Cookie 库往上找 Local State，拿到 DPAPI 解密的 os_crypt 密钥（v10/v11 用） */
function findLocalStateRoot(dbFile) {
  let dir = path.dirname(dbFile)
  for (let i = 0; i < 6; i += 1) {
    if (exists(path.join(dir, 'Local State'))) return dir
    const parent = path.dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return null
}

const keyCache = new Map()
async function winKey(root) {
  if (!root) throw new Error('没找到 Local State')
  if (!keyCache.has(root)) {
    keyCache.set(root, (async () => {
      const state = JSON.parse(fs.readFileSync(path.join(root, 'Local State'), 'utf8'))
      const enc = Buffer.from(state?.os_crypt?.encrypted_key ?? '', 'base64')
      if (enc.subarray(0, 5).toString() !== 'DPAPI') throw new Error('Local State 里没有 DPAPI 密钥')
      return dpapiUnprotect(enc.subarray(5).toString('base64'))
    })())
  }
  return keyCache.get(root)
}

/** 只查 qwenwork.* 的 Cookie 行：复制到 data/ 下的临时目录再读（不碰原库、不锁客户端） */
async function queryQwenRows(file) {
  const tmpBase = path.join(ROOT, 'data')
  fs.mkdirSync(tmpBase, { recursive: true })
  let dir = ''
  try {
    dir = fs.mkdtempSync(path.join(tmpBase, '.qw-'))
    const copy = path.join(dir, 'Cookies')
    fs.copyFileSync(file, copy)
    for (const ext of ['-journal', '-wal']) {
      try { fs.copyFileSync(file + ext, copy + ext) } catch { /* 没有就算了 */ }
    }
    let DatabaseSync
    try { ({ DatabaseSync } = await import('node:sqlite')) } catch (e) {
      throw new Error(`当前 Node 不支持 node:sqlite（需要 Node 22.5+）：${short(e?.message || e, 60)}`)
    }
    const db = new DatabaseSync(copy, { readOnly: true })
    try {
      const raw = db.prepare("select host_key, name, value, hex(encrypted_value) as ev, expires_utc / 1000 as expires_utc from cookies where host_key like '%qwenwork.%'").all()
      let version = 0
      try { version = Number(db.prepare("select value from meta where key = 'version'").get()?.value) || 0 } catch { /* 老库没有 meta 表 */ }
      return {
        version,
        rows: raw.map((r) => ({
          host_key: r.host_key,
          name: r.name,
          value: r.value ?? '',
          encrypted_value: Buffer.from(r.ev ?? '', 'hex'),
          expires_utc: Number(r.expires_utc) || 0,
        })),
      }
    } finally { db.close() }
  } catch (error) {
    if (error && (error.code === 'EBUSY' || error.code === 'EPERM' || error.code === 'EACCES' || /locked|busy/i.test(String(error.message)))) {
      const locked = new Error('cookie db locked')
      locked.locked = true
      throw locked
    }
    throw error
  } finally {
    if (dir) { try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* ignore */ } }
  }
}

/** 读一个 Cookie 库里 qwenwork 的 Cookie，按站点（ai/cn）分组。返回 { ai:[], cn:[], unreadable, tags } */
async function readQwenCookiesFromDb(db) {
  const { rows, version } = await queryQwenRows(db.file)
  if (!rows.length) return null
  const alive = rows.filter((r) => aliveRow(r))
  if (!alive.length) return null

  let key = null
  let keyError = null
  const stateRoot = findLocalStateRoot(db.file)
  try { key = await winKey(stateRoot) } catch (e) { keyError = e }

  const groups = { ai: [], cn: [] }
  const tags = new Map()
  let unreadable = 0
  for (const r of alive) {
    let value = r.value
    if (!value && r.encrypted_value.length) {
      const tag = r.encrypted_value.subarray(0, 3).toString()
      value = null
      if (key) {
        try { value = decryptCookie(r.encrypted_value, key, 'win32', version) } catch { value = null }
      }
      if (value === null || value === undefined) {
        unreadable += 1
        const t = /^v\d+$/.test(tag) ? tag : 'enc'
        tags.set(t, (tags.get(t) || 0) + 1)
        continue
      }
    }
    if (value === null || value === undefined) continue
    const host = String(r.host_key || '').toLowerCase()
    const region = /(^|\.)qwenwork\.ai$/.test(host) ? 'ai' : /(^|\.)qwenwork\.cn$/.test(host) ? 'cn' : null
    if (region) groups[region].push([r.name, String(value)])
  }

  const result = {}
  for (const region of REGION_ORDER) {
    const cookie = buildCookie(groups[region])
    if (cookie) result[region] = cookie
  }
  return { ...result, unreadable, tags, keyError }
}

/**
 * 找齐所有可用的 Cookie 候选。
 * 返回 { candidates: [{ cookie, label, region? }], unreadable: [{label, tags}], locked: [label], manualBad }
 */
async function discoverCandidates() {
  const candidates = []
  const unreadable = []
  const locked = []
  const seen = new Set()
  const push = (item) => {
    const key = `${item.region || '*'}\n${item.cookie}`
    if (seen.has(key)) return
    seen.add(key)
    candidates.push(item)
  }

  const manual = readManualCookie()
  if (manual?.cookie) push({ cookie: manual.cookie, label: manual.label })

  for (const store of chromiumRoots()) {
    for (const db of cookieDbsOf(store)) {
      let r
      try {
        r = await readQwenCookiesFromDb(db)
      } catch (error) {
        if (error?.locked) { locked.push(db.label); continue }
        continue
      }
      if (!r) continue
      for (const region of REGION_ORDER) {
        if (r[region]) push({ cookie: r[region], label: db.label, region })
      }
      if (r.unreadable > 0) unreadable.push({ label: db.label, tags: [...r.tags.keys()] })
    }
  }

  // 国际版优先（有每日刷新积分），其次国内版
  candidates.sort((a, b) => {
    const ra = a.region ? (a.region === 'ai' ? 0 : 1) : -1
    const rb = b.region ? (b.region === 'ai' ? 0 : 1) : -1
    return ra - rb
  })
  return { candidates, unreadable, locked, manualBad: Boolean(manual?.bad) }
}

// ───────────────────────── 千问办公接口 ─────────────────────────

function unwrap(json) {
  if (json && typeof json === 'object' && !Array.isArray(json)) {
    if (['ok', 'success', 'SUCCESS'].includes(json.code) && Object.prototype.hasOwnProperty.call(json, 'data')) return json.data
  }
  return json
}

async function api(region, pathname, cookie, { method = 'GET', body } = {}) {
  const meta = REGIONS[region]
  const headers = {
    accept: 'application/json, text/plain, */*',
    'user-agent': UA,
    'x-client-source': 'web',
    origin: meta.origin,
    referer: `${meta.origin}/app/`,
    cookie,
  }
  if (body !== undefined) headers['content-type'] = 'application/json'
  let res
  try {
    res = await fetch(`${meta.origin}${pathname}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (error) {
    throw new Error(`${meta.name}接口连不上（${short(error?.cause?.code || error?.message || error, 60)}）`)
  }
  const text = await res.text().catch(() => '')
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { /* 非 JSON */ }

  if (res.status === 401 || res.status === 403) {
    const err = new Error('登录已失效')
    err.auth = true
    throw err
  }
  if (!res.ok) {
    const why = json?.msg || json?.message || json?.detail || short(text, 80)
    throw new Error(`${pathname} HTTP ${res.status}${why ? `：${short(why, 80)}` : ''}`)
  }
  if (!json) throw new Error(`${pathname} 返回的不是 JSON`)
  const code = json?.code
  if (code !== undefined && code !== null && !['ok', 'success', 'SUCCESS', '0', 0].includes(code)) {
    const err = new Error(short(json.msg || json.message || json.detail || `code ${code}`, 120))
    if (/credential|auth|login|token|unauth/i.test(String(code))) err.auth = true
    throw err
  }
  return unwrap(json)
}

/** 用候选 Cookie 依次探测 国际版 → 国内版，找到第一个登录有效的会话 */
async function resolveSession(candidates) {
  for (const cand of candidates) {
    const regions = cand.region ? [cand.region] : REGION_ORDER
    for (const region of regions) {
      try {
        const me = await api(region, '/biz/user/v1/auth/me', cand.cookie)
        const info = await api(region, '/user/info', cand.cookie)
        return { cand, region, me, info }
      } catch (error) {
        if (error?.auth) continue
        throw error
      }
    }
  }
  return null
}

const balanceOf = (x) => {
  if (typeof x === 'number') return Number.isFinite(x) ? x : 0
  if (!x || typeof x !== 'object') return 0
  const n = Number(x.total_balance ?? x.balance ?? x.total ?? x.amount ?? 0)
  return Number.isFinite(n) ? n : 0
}

function normalizeWallet(data) {
  const source = data && typeof data === 'object' ? (data.wallet ?? data.wallets ?? data) : null
  if (!source || typeof source !== 'object') return null
  const keys = ['daily_credits', 'monthly_credits', 'longterm_credits', 'long_term_credits', 'daily', 'monthly', 'longterm']
  if (!keys.some((k) => k in source)) return null
  return {
    daily: balanceOf(source.daily_credits ?? source.daily),
    monthly: balanceOf(source.monthly_credits ?? source.monthly),
    longterm: balanceOf(source.longterm_credits ?? source.long_term_credits ?? source.longterm),
    raw: source,
  }
}

async function fetchWallet(region, cookie) {
  let lastError = null
  for (const pathname of ['/user/wallets', '/user/v2/wallets']) {
    try {
      const data = await api(region, pathname, cookie)
      const wallet = normalizeWallet(data)
      if (wallet) return wallet
      lastError = new Error(`${pathname} 返回里没有积分字段`)
    } catch (error) {
      if (error?.auth) throw error
      lastError = error
    }
  }
  throw lastError || new Error('钱包接口返回格式不认识')
}

const describeWallet = (w) => `每日刷新 ${w.daily}、月度 ${w.monthly}、长期 ${w.longterm}`

// ───────────────────────── 主入口 ─────────────────────────

export async function runQwenwork({ dryRun = false, log = () => {} } = {}) {
  const base = { platform: 'qwenwork', name: '千问办公', unit: '积分' }
  try {
    const found = await discoverCandidates()
    const hint = '在浏览器登录 qwenwork.ai（国际版每天 200 积分）后重试；若提示读不了 Cookie，就把浏览器里的 Cookie 粘贴到 data/qwenwork-cookie.txt（详见 README「千问办公」）'

    if (!found.candidates.length) {
      // 浏览器里有 qwenwork 的登录，但全是新版加密（v20）解不开：给出可操作的提示，而不是静默跳过
      const v20 = found.unreadable.filter((u) => u.tags.includes('v20'))
      if (v20.length) {
        const labels = [...new Set(v20.map((u) => u.label.replace(/（.*?）/g, '')))].join('、')
        return {
          ...base, ok: false, outcome: 'auth', points: 0,
          message: short(`检测到 ${labels} 里登录过千问办公，但新版浏览器的 Cookie 是应用绑定加密（v20），脚本读不了：请按 README「千问办公」用 F12 的「Copy as cURL」把 Cookie 粘贴到 data/qwenwork-cookie.txt`, 230),
        }
      }
      const undecryptable = found.unreadable.length
        ? `${[...new Set(found.unreadable.map((u) => u.label.replace(/（.*?）/g, '')))].join('、')} 里的千问办公 Cookie 解不开（新版加密或权限不足）`
        : ''
      const extra = [
        found.manualBad ? 'data/qwenwork-cookie.txt 里没解析出有效 Cookie' : '',
        undecryptable,
        found.locked.length ? `${found.locked.join('、')} 正在运行、Cookie 库被锁住读不了` : '',
      ].filter(Boolean).join('；')
      return { ...base, ok: true, outcome: 'skip', points: 0, message: short(`未检测到千问办公登录（${hint}${extra ? `；${extra}` : ''}）`, 240) }
    }

    for (const c of found.candidates) log(`[千问办公] 尝试登录态：${c.label}${c.region ? `（${REGIONS[c.region].name}）` : ''}`)
    const session = await resolveSession(found.candidates)
    if (!session) {
      const first = found.candidates[0]
      const label = first.label
      let how = '请在浏览器重新登录 qwenwork.ai（国内版为 qwenwork.cn）后重试，或重新复制 Cookie 到 data/qwenwork-cookie.txt'
      if (first.region === 'cn') how = '请在浏览器重新登录 qwenwork.cn 后重跑（国内版只更新状态，不会多出积分）'
      else if (first.region === 'ai') how = '请在浏览器重新登录 qwenwork.ai，或重新复制 Cookie 到 data/qwenwork-cookie.txt'
      return {
        ...base, ok: false, outcome: 'auth', points: 0,
        message: short(`千问办公登录已失效（来源：${label}）：${how}`, 220),
      }
    }

    const { cand, region } = session
    const meta = REGIONS[region]
    const name = meta.name
    log(`[千问办公] 已登录 ${name}（来源：${cand.label}）`)

    let wallet = await fetchWallet(region, cand.cookie)
    // 国际版每日积分到账可能略有延迟：余额是 0 时隔 1.5 秒再看两次
    if (!dryRun && region === 'ai' && wallet.daily <= 0) {
      for (let i = 0; i < 2 && wallet.daily <= 0; i += 1) {
        await sleep(1500)
        try { wallet = await fetchWallet(region, cand.cookie) } catch { /* 保持上一次结果 */ }
      }
    }

    const detail = { region, source: cand.label, wallet: wallet.raw }

    if (dryRun) {
      return {
        ...base, name, ok: true, outcome: 'dry', points: 0,
        message: `已登录（来源：${cand.label}）；${describeWallet(wallet)}`,
        detail,
      }
    }

    const today = beijingDayKey()
    const prev = loadState().qwenwork || {}
    const recordedToday = prev.day === today && prev.region === region

    if (wallet.daily > 0) {
      if (recordedToday) {
        return {
          ...base, name, ok: true, outcome: 'already', points: 0,
          message: `今天已领过（每日刷新积分余额 ${wallet.daily} 积分）`,
          detail,
        }
      }
      saveState({ qwenwork: { day: today, region, points: wallet.daily, at: Date.now() } })
      return {
        ...base, name, ok: true, outcome: 'claimed', points: wallet.daily,
        message: `每日刷新积分已到账：+${wallet.daily} 积分（当日有效；月度 ${wallet.monthly}，长期 ${wallet.longterm}）`,
        detail,
      }
    }

    if (recordedToday) {
      return { ...base, name, ok: true, outcome: 'already', points: 0, message: '今天已领过（每日刷新积分已用完）', detail }
    }
    if (region === 'cn') {
      return {
        ...base, name, ok: true, outcome: 'dry', points: 0,
        message: `已登录（来源：${cand.label}）：国内版个人版自 2026-11-01 起已取消每日登录赠分，当前每日刷新积分 0；月度 ${wallet.monthly}、长期 ${wallet.longterm}`,
        detail,
      }
    }
    return {
      ...base, name, ok: true, outcome: 'not_yet', points: 0,
      message: `已登录，但每日刷新积分暂为 0（今日额度可能已用完，或还没刷新到账；稍后再跑一次）`,
      detail,
    }
  } catch (error) {
    if (error?.auth) {
      return {
        ...base, ok: false, outcome: 'auth', points: 0,
        message: '千问办公登录已失效：请在浏览器重新登录 qwenwork.ai（或更新 data/qwenwork-cookie.txt）',
      }
    }
    return { ...base, ok: false, outcome: 'error', points: 0, message: `失败：${short(error?.message || error, 160)}` }
  }
}