// WorkBuddy（腾讯 WorkBuddy 桌面端）每日签到领积分
//
// 接口（WorkBuddy 客户端自己在用）：
//   POST https://copilot.tencent.com/v2/billing/meter/checkin-activity-status   签到活动状态
//   POST https://copilot.tencent.com/v2/billing/meter/daily-checkin              领取今日积分
//   POST https://copilot.tencent.com/v2/billing/meter/get-user-resource          积分余额
// 凭据：~/.workbuddy/auth/workbuddy-desktop.info 里的 accessToken（新版本是 $wbEncrypted 加密信封，
// 需要借用 WorkBuddy 客户端自带的运行时解密，密钥不出客户端进程）。

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { dig, runProcess, short } from './common.mjs'

const DEFAULT_ENDPOINT = 'https://copilot.tencent.com'
const TIMEOUT_MS = 30_000
const CODE_ALREADY = new Set([10001, 1001])
const CODE_INACTIVE = new Set([1002, 1003])

// 在 WorkBuddy 客户端运行时里执行的解密小脚本（ELECTRON_RUN_AS_NODE=1）。
// 思路参考开源项目 88lin/workbuddy-auto-signin（MIT）：用客户端自己的
// electron_browser_workbuddy_storage.loggerGet() 拿密钥并解开信封，明文只经管道返回。
const HELPER_JS = `
'use strict';
const crypto = require('crypto');
const fail = (reason) => { throw { reason }; };
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
function b64(value, length) {
  if (typeof value !== 'string' || value.length > 65536) fail('INVALID_FORMAT');
  const bytes = Buffer.from(value, 'base64');
  if (bytes.toString('base64') !== value || (length !== undefined && bytes.length !== length)) fail('INVALID_FORMAT');
  return bytes;
}
function utf8(bytes) {
  const text = bytes.toString('utf8');
  if (!Buffer.from(text, 'utf8').equals(bytes)) fail('INVALID_FORMAT');
  return text;
}
function decode(value) {
  if (!isObj(value) || Object.keys(value).sort().join(',') !== '$wbEncrypted,envelope' || value.$wbEncrypted !== 1) fail('UNSUPPORTED_ENVELOPE');
  let envelope;
  try { envelope = JSON.parse(utf8(b64(value.envelope))); } catch (e) { fail(e.reason || 'INVALID_FORMAT'); }
  if (!isObj(envelope) || !Number.isInteger(envelope.suite)) fail('INVALID_FORMAT');
  if (envelope.suite !== 1) fail('UNSUPPORTED_ENVELOPE');
  if (Object.keys(envelope).sort().join(',') !== 'authTag,ciphertext,keyId,nonce,suite' || typeof envelope.keyId !== 'string' || !/^[0-9a-f]{16}$/.test(envelope.keyId)) fail('INVALID_FORMAT');
  return { keyId: envelope.keyId, nonce: b64(envelope.nonce, 12), tag: b64(envelope.authTag, 16), ciphertext: b64(envelope.ciphertext) };
}
function nativeStorage() {
  try {
    const storage = process._linkedBinding('electron_browser_workbuddy_storage');
    if (typeof storage.loggerGet !== 'function') fail('RUNTIME_UNAVAILABLE');
    return storage;
  } catch (_) { fail('RUNTIME_UNAVAILABLE'); }
}
function decrypt(envelope) {
  let payload;
  try { payload = JSON.parse(nativeStorage().loggerGet()); } catch (_) { fail('RUNTIME_UNAVAILABLE'); }
  let key, plaintext;
  try {
    if (!isObj(payload) || payload.version !== 1) fail('RUNTIME_UNAVAILABLE');
    let secret;
    try { secret = b64(payload.atRestSecretKey, 32); } catch (_) { fail('RUNTIME_UNAVAILABLE'); }
    const empty = secret.every((b) => b === 0);
    secret.fill(0);
    if (empty) fail('RUNTIME_UNAVAILABLE');
    key = crypto.createHash('sha256').update(payload.atRestSecretKey, 'utf8').digest();
    payload = null;
    if (crypto.createHash('sha256').update(key).digest('hex').slice(0, 16) !== envelope.keyId) fail('KEY_MISMATCH');
    const lp = (s) => { const bytes = Buffer.from(s, 'utf8'); const len = Buffer.alloc(4); len.writeUInt32BE(bytes.length); return Buffer.concat([len, bytes]); };
    const aad = Buffer.concat([Buffer.from('WB-AAD\\0', 'ascii'), Buffer.from([1]), lp('WBEV1'), lp('sym-v1'), Buffer.from([0, 0, 0, 1]), lp(envelope.keyId), Buffer.from([2, 0, 0])]);
    try {
      const cipher = crypto.createDecipheriv('aes-256-gcm', key, envelope.nonce, { authTagLength: 16 });
      cipher.setAAD(aad); cipher.setAuthTag(envelope.tag);
      plaintext = Buffer.concat([cipher.update(envelope.ciphertext), cipher.final()]);
    } catch (_) { fail('DECRYPT_FAILED'); }
    const token = utf8(plaintext);
    if (!token.length || token.length > 32768 || !/^[A-Za-z0-9._~+\\/-]+=*$/.test(token)) fail('INVALID_FORMAT');
    return token;
  } finally {
    if (key) key.fill(0);
    if (plaintext) plaintext.fill(0);
  }
}
let chunks = [], size = 0;
function reply(value) { process.stdout.write(JSON.stringify({ version: 1, ...value }), () => process.exit(value.ok ? 0 : 1)); }
process.stdin.on('data', (chunk) => { size += chunk.length; if (size > 65536) reply({ ok: false, reason: 'INVALID_FORMAT' }); else chunks.push(chunk); });
process.stdin.on('error', () => reply({ ok: false, reason: 'HELPER_PROTOCOL' }));
process.stdin.on('end', () => {
  try {
    const request = JSON.parse(utf8(Buffer.concat(chunks)));
    if (!isObj(request) || request.version !== 1 || request.operation !== 'decrypt') fail('HELPER_PROTOCOL');
    reply({ ok: true, accessToken: decrypt(decode(request.value)) });
  } catch (e) {
    const reasons = ['INVALID_FORMAT', 'UNSUPPORTED_ENVELOPE', 'RUNTIME_UNAVAILABLE', 'KEY_MISMATCH', 'DECRYPT_FAILED', 'HELPER_PROTOCOL'];
    reply({ ok: false, reason: reasons.includes(e.reason) ? e.reason : 'HELPER_PROTOCOL' });
  }
});
`

function authFileCandidates() {
  const home = os.homedir()
  const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
  return [
    path.join(home, '.workbuddy', 'auth', 'workbuddy-desktop.info'),
    path.join(local, 'CodeBuddyExtension', 'Data', 'Public', 'auth', 'workbuddy-desktop.info'),
  ]
}

function parseUninstallPaths(text) {
  const out = []
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = line.match(/^"([^"]+?)\\Uninstall[^"]*?\.exe"/i) || line.match(/^([A-Za-z]:\\[^"]*?)\\Uninstall[^"]*?\.exe/i)
    if (m && /workbuddy/i.test(line)) out.push(m[1])
  }
  return [...new Set(out)]
}

async function findInstallDirs() {
  const dirs = []
  const script = [
    "$paths = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'",
    "Get-ItemProperty -Path $paths -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -match 'WorkBuddy' -and $_.UninstallString } | ForEach-Object { $_.UninstallString }",
  ].join('; ')
  const r = await runProcess('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { timeoutMs: 20_000 })
  dirs.push(...parseUninstallPaths(r.stdout))
  const home = os.homedir()
  const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
  dirs.push(path.join(local, 'Programs', 'WorkBuddy'))
  if (process.env.ProgramFiles) dirs.push(path.join(process.env.ProgramFiles, 'WorkBuddy'))
  if (process.env['ProgramFiles(x86)']) dirs.push(path.join(process.env['ProgramFiles(x86)'], 'WorkBuddy'))
  return dirs.filter((d) => { try { return fs.existsSync(d) } catch { return false } })
}

function pickVersionedExe(installDir) {
  const versionsDir = path.join(installDir, 'versions')
  let names = []
  try { names = fs.readdirSync(versionsDir) } catch { return null }
  // 优先正在运行的版本（last-launch.json），否则按版本号从高到低
  let pref = null
  try {
    const ll = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.workbuddy', 'last-launch.json'), 'utf8'))
    if (ll?.version) pref = String(ll.version)
  } catch { /* ignore */ }
  const valid = names.filter((n) => fs.existsSync(path.join(versionsDir, n, 'WorkBuddy-app.exe')))
  if (!valid.length) return null
  const key = (v) => v.split(/[^0-9]+/).filter(Boolean).map(Number)
  const cmp = (a, b) => { const x = key(a), y = key(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d } return 0 }
  valid.sort(cmp)
  const chosen = pref && valid.includes(pref) ? pref : valid[valid.length - 1]
  return path.join(versionsDir, chosen, 'WorkBuddy-app.exe')
}

async function findWorkBuddyRuntime() {
  const override = process.env.WORKBUDDY_EXE
  if (override) {
    if (!fs.existsSync(override)) throw new Error('WORKBUDDY_EXE 指向的文件不存在')
    if (/^workbuddy-app\.exe$/i.test(path.basename(override))) return override
    const v = pickVersionedExe(path.dirname(override))
    if (v) return v
    return override
  }
  for (const dir of await findInstallDirs()) {
    const exe = pickVersionedExe(dir)
    if (exe) return exe
  }
  throw new Error('没找到 WorkBuddy 客户端程序（可用环境变量 WORKBUDDY_EXE 指定 WorkBuddy-app.exe 路径）')
}

async function decryptAccessToken(value) {
  const exe = await findWorkBuddyRuntime()
  const env = {}
  for (const [k, v] of Object.entries(process.env)) {
    if (/^(NODE_|ELECTRON_|WORKBUDDY_)/i.test(k)) continue
    env[k] = v
  }
  env.ELECTRON_RUN_AS_NODE = '1'
  const request = JSON.stringify({ version: 1, operation: 'decrypt', value })
  const r = await runProcess(exe, ['-e', HELPER_JS], { input: request, env, timeoutMs: 60_000 })
  let reply = null
  for (const line of r.stdout.split(/\r?\n/)) {
    const s = line.trim()
    if (!s.startsWith('{')) continue
    try { const o = JSON.parse(s); if (o && o.version === 1) reply = o } catch { /* 启动器前缀日志，跳过 */ }
  }
  if (!reply) throw new Error(`WorkBuddy 凭据解密失败（客户端未返回结果，退出码 ${r.code}）`)
  if (reply.ok !== true || typeof reply.accessToken !== 'string') {
    const reasons = {
      RUNTIME_UNAVAILABLE: '客户端运行时不支持解密接口',
      KEY_MISMATCH: '凭据与客户端版本的密钥不匹配',
      DECRYPT_FAILED: '加密凭据认证失败（凭据可能已损坏）',
      UNSUPPORTED_ENVELOPE: '凭据加密格式版本不识别',
    }
    throw new Error(`WorkBuddy 凭据解密失败：${reasons[reply.reason] || reply.reason || '未知原因'}`)
  }
  return reply.accessToken
}

async function loadCredential() {
  const file = authFileCandidates().find((f) => { try { return fs.existsSync(f) } catch { return false } })
  if (!file) throw new Error('没找到 WorkBuddy 登录凭据，请先打开并登录 WorkBuddy 桌面端')
  let session
  try { session = JSON.parse(fs.readFileSync(file, 'utf8')) } catch (e) { throw new Error(`WorkBuddy 凭据文件读不出来：${short(e.message, 80)}`) }
  const auth = session?.auth
  const account = session?.account
  if (!auth || !account?.uid) throw new Error('WorkBuddy 凭据不完整，请重新登录桌面端')
  let token = auth.accessToken
  if (token && typeof token === 'object') token = await decryptAccessToken(token)
  if (typeof token !== 'string' || !token) throw new Error('WorkBuddy 凭据里没有 accessToken')
  let domain = auth.domain || 'www.workbuddy.cn'
  if (/^www\.workbuddy\.ai$/i.test(domain)) domain = 'www.workbuddy.ai'
  const endpoint = (auth.endpoint || (/^www\.workbuddy\.ai$/i.test(domain) ? 'https://www.workbuddy.ai' : DEFAULT_ENDPOINT)).replace(/\/+$/, '')
  return { token, uid: String(account.uid), enterpriseId: account.enterpriseId ? String(account.enterpriseId) : '', domain, endpoint }
}

function buildHeaders(cred) {
  const headers = {
    Accept: 'application/json',
    Authorization: `Bearer ${cred.token}`,
    'Content-Type': 'application/json',
    'X-User-Id': cred.uid,
    'User-Agent': 'WorkBuddy',
    'X-Domain': cred.domain,
  }
  if (cred.enterpriseId) {
    headers['X-Enterprise-Id'] = cred.enterpriseId
    headers['X-Tenant-Id'] = cred.enterpriseId
  }
  return headers
}

async function postJson(cred, pathname, body = {}) {
  let res
  try {
    res = await fetch(`${cred.endpoint}${pathname}`, {
      method: 'POST',
      headers: buildHeaders(cred),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (error) {
    throw new Error(`连不上 WorkBuddy 接口：${short(error?.message || error, 80)}`)
  }
  const text = await res.text()
  if (res.status === 401 || res.status === 403) throw new Error(`WorkBuddy 登录已失效（HTTP ${res.status}），请重新登录 WorkBuddy 桌面端`)
  if (!res.ok) throw new Error(`WorkBuddy 接口 HTTP ${res.status}：${short(text, 100)}`)
  try { return JSON.parse(text) } catch { throw new Error(`WorkBuddy 接口返回无法解析：${short(text, 100)}`) }
}

function apiOk(json) {
  const code = json && typeof json === 'object' ? json.code : undefined
  return code === undefined || code === null || Number(code) === 0
}

export async function workbuddyStatus(cred) {
  const json = await postJson(cred, '/v2/billing/meter/checkin-activity-status')
  if (!apiOk(json)) throw new Error(`查签到状态失败：${short(json?.msg || json?.message || `code ${json?.code}`, 80)}`)
  return {
    active: dig(json, 'active') === true,
    todayCheckedIn: dig(json, 'today_checked_in') === true,
    streakDays: Number(dig(json, 'streak_days')) || 0,
    dailyCredit: Number(dig(json, 'daily_credit')) || 0,
    todayCredit: Number(dig(json, 'today_credit')) || 0,
    totalCredits: Number(dig(json, 'total_credits')) || 0,
    activityName: String(dig(json, 'activity_name') || ''),
  }
}

export async function workbuddyBalance(cred) {
  try {
    const json = await postJson(cred, '/v2/billing/meter/get-user-resource')
    if (!apiOk(json)) return null
    const data = json.data && typeof json.data === 'object' ? json.data : json
    // 实际结构：{ data: { Response: { Data: { TotalCount, TotalDosage, Accounts: [...] } } } }
    const rd = data?.Response?.Data ?? data?.response?.data ?? data
    const list = Array.isArray(rd?.Accounts) ? rd.Accounts
      : Array.isArray(data.packages) ? data.packages
        : Array.isArray(data.PackageList) ? data.PackageList : []
    let sum = 0
    let active = 0
    for (const p of list) {
      const status = p.Status ?? p.status
      if (status !== undefined && status !== null && Number(status) !== 0) continue // 非 0 = 已过期/已用完
      active += 1
      sum += Number(p.CapacityRemain ?? p.cycleCapacityRemain ?? p.remaining ?? 0) || 0
    }
    const total = Number(rd?.TotalDosage)
    const remaining = list.length ? sum : (Number.isFinite(total) ? total : 0)
    return { remaining, active, count: list.length }
  } catch { return null }
}

export async function workbuddyCheckin(cred) {
  const json = await postJson(cred, '/v2/billing/meter/daily-checkin')
  const code = Number(json?.code ?? 0)
  if (CODE_ALREADY.has(code)) return { state: 'already', message: json?.msg || json?.message || '今天已签到' }
  if (CODE_INACTIVE.has(code)) return { state: 'inactive', message: json?.msg || json?.message || '当前没有领取资格' }
  if (!apiOk(json)) throw new Error(`领取失败：${short(json?.msg || json?.message || `code ${json?.code}`, 80)}`)
  return {
    state: 'signed',
    credit: Number(dig(json, 'credit')) || 0,
    streakDays: Number(dig(json, 'streak_days')) || 0,
  }
}

export async function runWorkbuddy({ dryRun = false } = {}) {
  const base = { platform: 'workbuddy', name: 'WorkBuddy', unit: '积分' }
  try {
    const cred = await loadCredential()
    const st = await workbuddyStatus(cred)
    const bal = await workbuddyBalance(cred)
    const balText = bal ? `，余额 ${bal.remaining} 积分` : ''

    if (dryRun) {
      return {
        ...base, ok: true, outcome: 'dry', points: 0,
        message: st.todayCheckedIn
          ? `今天已签（${st.streakDays ? `连续 ${st.streakDays} 天，` : ''}今日 +${st.todayCredit || st.dailyCredit} 积分${balText}）`
          : st.active ? `今天可领 ${st.dailyCredit} 积分${balText}` : `当前没有进行中的签到活动${balText}`,
        detail: st,
      }
    }

    if (st.todayCheckedIn) {
      return { ...base, ok: true, outcome: 'already', points: 0, message: `今天已签过（${st.streakDays ? `连续 ${st.streakDays} 天，` : ''}今日 +${st.todayCredit || st.dailyCredit} 积分${balText}）`, detail: st }
    }
    if (!st.active) {
      return { ...base, ok: false, outcome: 'inactive', points: 0, message: `当前没有进行中的签到活动${st.activityName ? `（${st.activityName}）` : ''}`, detail: st }
    }
    const r = await workbuddyCheckin(cred)
    if (r.state === 'signed') {
      const streak = r.streakDays || st.streakDays
      return {
        ...base, ok: true, outcome: 'claimed', points: r.credit || 0,
        message: `签到成功 +${r.credit ?? '?'} 积分（${streak ? `连续 ${streak} 天，` : ''}累计 ${st.totalCredits} 积分${balText}）`,
        detail: { ...st, ...r },
      }
    }
    if (r.state === 'already') {
      return { ...base, ok: true, outcome: 'already', points: 0, message: `今天已签过（${r.message}${balText}）`, detail: st }
    }
    return { ...base, ok: false, outcome: 'inactive', points: 0, message: r.message, detail: st }
  } catch (error) {
    return { ...base, ok: false, outcome: 'error', points: 0, message: `失败：${short(error?.message || error, 140)}` }
  }
}