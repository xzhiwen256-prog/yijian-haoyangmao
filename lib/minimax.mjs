// MiniMax Code 每日签到领积分
//
// 接口（MiniMax Code 桌面端自己在用）：
//   GET  https://agent.minimax.cn/minimax-cloud/api/v1/signin/status?timezone_id=Asia/Shanghai
//   POST https://agent.minimax.cn/minimax-cloud/api/v1/signin/claim?timezone_id=Asia/Shanghai
//   GET  https://agent.minimax.cn/minimax-cloud/api/v1/credit/details      积分明细（用来复核是否真的入账）
// 凭据：~/.minimax/auth/<buildEnv>/<region>/mcode-public/auth.json（OAuth 令牌，过期时用 refresh token 续期并写回 App）。

import { createHash, randomBytes } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BEIJING_TZ, beijingDayKey, short } from './common.mjs'

const CLIENT_ID = 'mcode-public'
const OAUTH_SCOPES = ['agent.default']
const OAUTH_AUDIENCE = 'agent-backend'
// 客户端里硬编码的签名盐（网页 bundle 里的 axios 拦截器）
const SIGN_SALT = 'I*7Cf%WZ#S&%1RlZJ&C2'
// 用桌面端自己的 UA：网关会按 UA 区分真客户端和脚本
const DESKTOP_UA = 'MiniMaxAgent Mozilla/5.0 (Windows NT 10.0; Win64; x64) '
  + 'AppleWebKit/537.36 (KHTML, like Gecko) MiniMax/3.1.27 Chrome/148.0.7778.280 Safari/537.36'
const TIMEOUT_MS = 20_000
const DAY_CLAIMABLE = 2
const DAY_CLAIMED = 3
const SIGNIN_CREDIT_TYPE = 2
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const MATRIX_ORIGINS = {
  cn: { prod: 'https://agent.minimax.cn' },
  en: { prod: 'https://agent.minimax.io' },
}
const ACCOUNT_ORIGINS = {
  cn: { prod: 'https://account.minimax.cn' },
  en: { prod: 'https://account.minimax.io' },
}

function dataDir() {
  const home = os.homedir()
  if (process.env.MINIMAX_DATA_DIR) return process.env.MINIMAX_DATA_DIR
  for (const name of ['.minimax', '.mavis']) {
    const dir = path.join(home, name)
    if (fs.existsSync(dir)) return dir
  }
  return path.join(home, '.minimax')
}

function listNamespaces() {
  const auth = path.join(dataDir(), 'auth')
  const out = []
  let envs = []
  try { envs = fs.readdirSync(auth) } catch { return out }
  for (const buildEnv of envs) {
    if (!/^[a-z]+$/i.test(buildEnv)) continue
    let regions = []
    try { regions = fs.readdirSync(path.join(auth, buildEnv)) } catch { continue }
    for (const region of regions) {
      if (region !== 'cn' && region !== 'en') continue
      const home = path.join(auth, buildEnv, region, CLIENT_ID)
      const credentialPath = path.join(home, 'auth.json')
      const statePath = path.join(home, 'auth-state.json')
      if (fs.existsSync(credentialPath) || fs.existsSync(statePath)) {
        out.push({ buildEnv, region, home, credentialPath, statePath, lockPath: path.join(home, 'auth.lock') })
      }
    }
  }
  return out
}

function activeNamespace() {
  const found = listNamespaces()
  if (!found.length) return null
  let best = found[0]
  let bestTime = 0
  for (const ns of found) {
    try { const t = fs.statSync(ns.credentialPath).mtimeMs; if (t > bestTime) { bestTime = t; best = ns } } catch { /* ignore */ }
  }
  return best
}

function pickRecord(records, ns) {
  const service = `com.minimax.mcode.oauth.${ns.buildEnv}.${ns.region}\0`
  const candidates = Object.entries(records || {})
    .filter(([key, value]) => key.startsWith(service) && value && typeof value === 'object' && typeof value.accessToken === 'string' && value.accessToken)
    .sort((a, b) => (Number(b[1].generation) || 0) - (Number(a[1].generation) || 0))
  if (!candidates.length) return null
  const [key, raw] = candidates[0]
  return {
    key,
    accessToken: raw.accessToken,
    refreshToken: typeof raw.refreshToken === 'string' ? raw.refreshToken : '',
    expiresAtMs: Number(raw.expiresAtMs) || 0,
    generation: Number(raw.generation) || 0,
    loginEpoch: typeof raw.loginEpoch === 'string' ? raw.loginEpoch : '',
  }
}

function readCredential(ns) {
  let payload
  try { payload = JSON.parse(fs.readFileSync(ns.credentialPath, 'utf8')) } catch { return null }
  return pickRecord(payload?.records, ns)
}

function atomicWrite(file, text) {
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
  fs.writeFileSync(tmp, text)
  try { fs.renameSync(tmp, file) } catch (e) { try { fs.unlinkSync(tmp) } catch { /* ignore */ } throw e }
}

function writeCredential(ns, cred) {
  const payload = JSON.parse(fs.readFileSync(ns.credentialPath, 'utf8'))
  payload.schemaVersion = payload.schemaVersion || 1
  payload.records = payload.records || {}
  payload.records[cred.key] = {
    schemaVersion: 1,
    accessToken: cred.accessToken,
    refreshToken: cred.refreshToken,
    tokenType: 'Bearer',
    clientId: CLIENT_ID,
    scopes: OAUTH_SCOPES,
    audience: OAUTH_AUDIENCE,
    expiresAtMs: cred.expiresAtMs,
    generation: cred.generation,
    ...(cred.loginEpoch ? { loginEpoch: cred.loginEpoch } : {}),
  }
  atomicWrite(ns.credentialPath, JSON.stringify(payload, null, 2) + '\n')

  // auth-state.json 的 generation / expiresAtMs 必须和凭据保持一致，否则 App 会要求重新登录
  let state = {}
  try { state = JSON.parse(fs.readFileSync(ns.statePath, 'utf8')) || {} } catch { /* ignore */ }
  const next = {
    ...state,
    schemaVersion: 2,
    status: 'authenticated',
    storeKind: state.storeKind || 'file',
    clientId: CLIENT_ID,
    scopes: OAUTH_SCOPES,
    audience: OAUTH_AUDIENCE,
    buildEnv: ns.buildEnv,
    region: ns.region,
    generation: cred.generation,
    expiresAtMs: cred.expiresAtMs,
    ...(cred.loginEpoch ? { loginEpoch: cred.loginEpoch } : {}),
  }
  atomicWrite(ns.statePath, JSON.stringify(next, null, 2) + '\n')
}

/** 和 App 的 proper-lockfile 兼容的跨进程锁：锁目录 <lockPath>.lock */
async function withAuthLock(ns, fn) {
  const lockDir = `${ns.lockPath}.lock`
  const deadline = Date.now() + 15_000
  let held = false
  while (!held) {
    try { fs.mkdirSync(lockDir); held = true; break } catch (e) {
      if (e.code !== 'EEXIST') throw e
      try {
        const st = fs.statSync(lockDir)
        if (Date.now() - st.mtimeMs > 30_000) { fs.rmSync(lockDir, { recursive: true, force: true }); continue }
      } catch { continue }
      if (Date.now() > deadline) throw new Error('MiniMax 登录凭据正被占用（auth.lock），稍后再试')
      await sleep(80 + Math.floor(Math.random() * 120))
    }
  }
  const beat = setInterval(() => { try { const now = new Date(); fs.utimesSync(lockDir, now, now) } catch { /* ignore */ } }, 10_000)
  beat.unref?.()
  try { return await fn() } finally { clearInterval(beat); try { fs.rmSync(lockDir, { recursive: true, force: true }) } catch { /* ignore */ } }
}

async function refreshCredential(ns, cred) {
  if (!cred.refreshToken) throw new Error('MiniMax 登录凭据里没有 refresh token，请打开 MiniMax Code 重新登录')
  const origin = (ACCOUNT_ORIGINS[ns.region]?.[ns.buildEnv]) || ACCOUNT_ORIGINS[ns.region].prod
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: cred.refreshToken,
    client_id: CLIENT_ID,
    scope: OAUTH_SCOPES.join(' '),
    audience: OAUTH_AUDIENCE,
  }).toString()
  const res = await fetch(`${origin}/oauth2/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'MiniMaxCode' },
    body,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  let json = null
  try { json = await res.json() } catch { /* ignore */ }
  if (!res.ok || !json || !json.access_token) {
    const err = json?.error || `HTTP ${res.status}`
    if (err === 'invalid_grant') throw new Error('MiniMax 的 refresh token 已失效，请打开 MiniMax Code 重新登录一次')
    throw new Error(`MiniMax 续期失败（${err}）`)
  }
  const expiresIn = Number(json.expires_in) || 0
  if (!expiresIn) throw new Error('MiniMax 续期返回里没有 expires_in')
  return {
    key: cred.key,
    accessToken: json.access_token,
    refreshToken: typeof json.refresh_token === 'string' && json.refresh_token ? json.refresh_token : cred.refreshToken,
    expiresAtMs: Date.now() + expiresIn * 1000,
    generation: cred.generation + 1,
    loginEpoch: cred.loginEpoch,
  }
}

/** 取一个可用的 access token：快过期（<5 分钟）就续期并写回 App 的凭据文件 */
async function ensureCredential(ns) {
  const current = readCredential(ns)
  if (!current) throw new Error('这台机器上还没有 MiniMax Code 的登录状态，请先打开 MiniMax Code 登录')
  const remaining = current.expiresAtMs - Date.now()
  if (remaining > 5 * 60_000) return { cred: current, refreshed: false }
  return withAuthLock(ns, async () => {
    const fresh = readCredential(ns)
    if (fresh && fresh.expiresAtMs - Date.now() > 5 * 60_000 && fresh.accessToken !== current.accessToken) {
      return { cred: fresh, refreshed: false }
    }
    const base = fresh || current
    const next = await refreshCredential(ns, base)
    writeCredential(ns, next)
    return { cred: next, refreshed: true }
  })
}

function sign(ts, body) {
  return createHash('md5').update(`${ts}${SIGN_SALT}${body}`).digest('hex')
}

/** 带签名的请求；手动跟跳转（跨域跳转时 fetch 会剥掉 Authorization，必须自己重发） */
async function signedFetch(origin, pathname, { method = 'GET', token, body, timeoutMs = TIMEOUT_MS } = {}) {
  let url = `${origin}${pathname}`
  let m = method
  let payload = m === 'POST' ? (body ?? '{}') : undefined
  for (let hop = 0; hop <= 3; hop += 1) {
    const ts = Math.floor(Date.now() / 1000)
    const headers = {
      accept: 'application/json',
      'user-agent': DESKTOP_UA,
      'x-mavis-desktop-channel': 'desktop',
      authorization: `Bearer ${token}`,
      'x-timestamp': String(ts),
      'x-signature': sign(ts, m === 'POST' ? payload : ''),
    }
    if (m === 'POST') headers['content-type'] = 'application/json'
    const res = await fetch(url, {
      method: m,
      headers,
      ...(m === 'POST' ? { body: payload } : {}),
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (![301, 302, 303, 307, 308].includes(res.status)) return res
    const location = res.headers.get('location')
    if (!location) return res
    await res.text().catch(() => {})
    url = new URL(location, url).href
    if (res.status === 303 && m === 'POST') { m = 'GET'; payload = undefined }
  }
  throw new Error('MiniMax 签到接口反复跳转')
}

function originOf(ns, map) {
  return (map[ns.region]?.[ns.buildEnv]) || map[ns.region].prod
}

async function apiCall(ns, pathname, { method = 'GET', token, body } = {}) {
  const res = await signedFetch(originOf(ns, MATRIX_ORIGINS), pathname, { method, token, body })
  const text = await res.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { /* 非 JSON */ }
  if (res.status === 401 || res.status === 403) throw new Error(`MiniMax 登录已失效（HTTP ${res.status}），请打开 MiniMax Code 重新登录`)
  if (!res.ok) {
    const why = json?.error || json?.base_resp?.status_msg || json?.message || short(text, 80)
    throw new Error(`MiniMax 接口 HTTP ${res.status}：${short(why, 100)}`)
  }
  if (!json) throw new Error('MiniMax 接口返回的不是 JSON')
  const code = typeof json.base_resp?.status_code === 'number' ? json.base_resp.status_code : 0
  if (code !== 0) throw new Error(`MiniMax 接口报错：${short(json.base_resp?.status_msg || `code ${code}`, 80)}`)
  if (!json.data || typeof json.data !== 'object') throw new Error('MiniMax 接口没有返回 data')
  return json.data
}

function normalizePanel(panel) {
  const days = Array.isArray(panel?.days) ? panel.days : []
  const list = days.map((d) => ({
    dayNo: Number(d.day_no) || 0,
    points: Number(d.points) || 0,
    bonusPoints: Number(d.bonus_points) || 0,
    status: Number(d.status) || 0,
    isToday: Boolean(d.is_today),
  })).sort((a, b) => a.dayNo - b.dayNo)
  const today = list.find((d) => d.isToday) || null
  return {
    days: list,
    today,
    claimable: list.some((d) => d.status === DAY_CLAIMABLE),
    claimedDays: list.filter((d) => d.status === DAY_CLAIMED).length,
    totalPoints: list.filter((d) => d.status === DAY_CLAIMED).reduce((s, d) => s + d.points + d.bonusPoints, 0),
  }
}

async function fetchPanel(ns, token) {
  const data = await apiCall(ns, `/minimax-cloud/api/v1/signin/status?timezone_id=${encodeURIComponent(BEIJING_TZ)}`, { token })
  return normalizePanel(data)
}

async function claim(ns, token) {
  const data = await apiCall(ns, `/minimax-cloud/api/v1/signin/claim?timezone_id=${encodeURIComponent(BEIJING_TZ)}`, { method: 'POST', token, body: '{}' })
  const result = Number(data.claim_result) || 0
  return {
    claimResult: result,
    claimed: result === 1,
    alreadyClaimed: result === 2,
    dayNo: Number(data.day_no) || 0,
    points: Number(data.points) || 0,
    expireAtMs: Number(data.expire_at_ms) || 0,
    panel: data.panel ? normalizePanel(data.panel) : null,
  }
}

async function fetchCredits(ns, token) {
  const res = await signedFetch(originOf(ns, MATRIX_ORIGINS), '/minimax-cloud/api/v1/credit/details?page=1&page_size=100', { token })
  const text = await res.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { /* ignore */ }
  if (!res.ok || !json) throw new Error(`读 MiniMax 积分明细失败（HTTP ${res.status}）`)
  const list = Array.isArray(json.details) ? json.details : Array.isArray(json.data?.details) ? json.data.details : []
  return list.map((d) => ({
    creditType: Number(d.credit_type) || 0,
    granted: Number.parseFloat(d.granted_amount) || 0,
    remaining: Number.parseFloat(d.remaining_amount) || 0,
    grantedAtMs: Number(d.granted_at_ms) || 0,
  }))
}

async function creditedToday(ns, token) {
  try {
    const entries = await fetchCredits(ns, token)
    const today = beijingDayKey()
    return entries.filter((e) => e.creditType === SIGNIN_CREDIT_TYPE && e.granted > 0 && e.grantedAtMs > 0 && beijingDayKey(e.grantedAtMs) === today).length
  } catch { return null }
}

function describePanel(panel) {
  const t = panel.today
  if (!t) return '签到表里没有今天'
  const pts = t.points + t.bonusPoints
  if (t.status === DAY_CLAIMED) return `今天已签（第 ${t.dayNo} 天，+${pts} 分）`
  if (t.status === DAY_CLAIMABLE) return `今天可领 ${pts} 分（第 ${t.dayNo} 天）`
  return `今天（第 ${t.dayNo} 天）现在不可领（status=${t.status}）`
}

export async function runMinimax({ dryRun = false } = {}) {
  const base = { platform: 'minimax', name: 'MiniMax Code', unit: '分' }
  try {
    const ns = activeNamespace()
    if (!ns) throw new Error('没找到 MiniMax Code 的登录目录，请先打开 MiniMax Code 登录')
    const { cred, refreshed } = await ensureCredential(ns)
    const token = cred.accessToken
    const panel = await fetchPanel(ns, token)

    if (dryRun) {
      return { ...base, ok: true, outcome: 'dry', points: 0, message: describePanel(panel) + (refreshed ? '（登录状态已自动续期）' : ''), detail: panel }
    }

    const before = await creditedToday(ns, token)
    if (before !== null && before > 0) {
      return { ...base, ok: true, outcome: 'already', points: 0, message: describePanel(panel), detail: panel }
    }
    if (!panel.claimable && panel.today?.status === DAY_CLAIMED && before === null) {
      return { ...base, ok: true, outcome: 'already', points: 0, message: describePanel(panel), detail: panel }
    }

    const r = await claim(ns, token)
    const dayNo = r.dayNo || panel.today?.dayNo || 0
    let after = before
    if (before !== null) {
      after = before
      for (let i = 0; i < 6; i += 1) {
        if (i > 0) await sleep(1500)
        after = await creditedToday(ns, token)
        if (after === null || after > before) break
      }
    }
    const verified = after !== null && after > before
    if (after !== null && before !== null && after <= before) {
      return {
        ...base, ok: false, outcome: 'error', points: 0,
        message: '签到接口说领到了，但积分明细里没有今天的入账（请求可能被风控降级），这次不算签到成功',
      }
    }
    if (r.claimed || verified) {
      const pts = r.points || (panel.today ? panel.today.points + panel.today.bonusPoints : 0)
      return {
        ...base, ok: true, outcome: 'claimed', points: pts,
        message: `签到成功：第 ${dayNo} 天，+${pts} 分${verified ? '' : '（积分明细暂未刷新，未复核）'}`,
        detail: { ...panel, claim: r },
      }
    }
    if (r.alreadyClaimed) {
      const pts = panel.today ? panel.today.points + panel.today.bonusPoints : 0
      return { ...base, ok: true, outcome: 'already', points: 0, message: `今天已签过（第 ${dayNo} 天，今日 +${pts} 分）`, detail: panel }
    }
    return { ...base, ok: false, outcome: 'error', points: 0, message: `签到接口返回了未知结果（claim_result=${r.claimResult}）` }
  } catch (error) {
    return { ...base, ok: false, outcome: 'error', points: 0, message: `失败：${short(error?.message || error, 140)}` }
  }
}