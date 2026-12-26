// 豆包（豆包电脑版 / 豆包工作）每日签到「天天领额度」
//
// 接口（豆包 pc 端活动页自己在用）：
//   POST https://www.doubao.com/alice/ug/campaign/v3/detail/       任务面板（含今天签没签）
//   POST https://www.doubao.com/alice/ug/campaign/landing/checkin  领取（服务端幂等）
// 鉴权用 doubao.com 的登录 Cookie，从本机豆包电脑版的 Cookie 库里读（Chromium v10 + Windows DPAPI 解密）。
//
// 豆包对每日首签加了客户端原生签名 + 风控校验：纯 HTTP 请求有时会被拦，返回 code 710010702（系统错误）。
// 这时脚本会自动走 CDP 兜底：用调试端口拉起豆包客户端，在真实客户端页面里点「立即签到」按钮。
// 如果客户端里点也返回「签到失败/系统错误」，说明是豆包官方对这个账号的临时风控，过几小时或明天再试。

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createDecipheriv, createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { ROOT, beijingDayKey, dpapiUnprotect, loadState, runProcess, saveState, short } from './common.mjs'

/**
 * 找一个能创建临时目录的地方。
 * 打包成 exe 后进程的写入权限被限制在程序所在目录树里，
 * 系统临时目录和用户目录都会 EPERM，所以优先用程序自己的 data\tmp。
 */
function makeTempDir(prefix) {
  const bases = [path.join(ROOT, 'data', 'tmp'), os.tmpdir(), process.cwd()]
  let lastError = null
  for (const base of bases) {
    try {
      fs.mkdirSync(base, { recursive: true })
      return fs.mkdtempSync(path.join(base, prefix))
    } catch (e) {
      lastError = e
    }
  }
  throw lastError || new Error('找不到可写的临时目录')
}

const DETAIL_URL = 'https://www.doubao.com/alice/ug/campaign/v3/detail/'
const CHECKIN_URL = 'https://www.doubao.com/alice/ug/campaign/landing/checkin'
const CAMPAIGN_GROUP = 'pc_incentive_task_mvp_v3'
const CODE_LOGIN_INVALID = 710012001
const CODE_RISK_BLOCKED = 710010702
const TIMEOUT_MS = 20_000
const HOSTS = ['doubao.com', '.doubao.com', 'www.doubao.com']

const CLIENT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) DoubaoDesktop/2.32.6 Chrome/147.0.7727.149 Safari/537.36'
const COMMON_PARAMS = {
  version_code: '20800',
  language: 'zh',
  device_platform: 'web',
  doubao_device_platform: 'web',
  aid: '497858',
  real_aid: '497858',
  pkg_type: 'release_version',
  pc_version: '2.32.6',
  doubao_pc_version: '5.72.66',
  samantha_web: '1',
  web_platform: 'desktop',
  'use-olympus-account': '1',
  web_tab_id: '0',
}

class DoubaoAuthError extends Error {}
class DoubaoRiskError extends Error {}
class DoubaoCookieLockedError extends Error {}
class DoubaoNoTaskError extends Error {
  constructor(message, detail) { super(message); this.detail = detail }
}

function cookieRoots() {
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
  return [
    { label: '豆包工作', root: path.join(local, 'DoubaoWork', 'User Data') },
    { label: '豆包', root: path.join(local, 'Doubao', 'User Data') },
  ]
}

function cookieDbs(root) {
  let names = []
  try { names = fs.readdirSync(root) } catch { return [] }
  const out = []
  for (const profile of names.filter((n) => n === 'Default' || /^Profile \d+$/.test(n)).sort()) {
    for (const rel of [['Network', 'Cookies'], ['Cookies']]) {
      const file = path.join(root, profile, ...rel)
      if (fs.existsSync(file)) { out.push({ profile, file }); break }
    }
  }
  return out
}

// 豆包客户端运行时，Chromium 会对 Cookies 库加独占锁（复制会 EBUSY），读不到登录态时给出明确提示
async function queryCookies(dbFile) {
  const dir = makeTempDir('checkin-doubao-')
  try {
    const copy = path.join(dir, 'Cookies')
    try {
      fs.copyFileSync(dbFile, copy)
    } catch (e) {
      throw new DoubaoCookieLockedError(e?.code || 'locked')
    }
    for (const ext of ['-wal', '-shm', '-journal']) {
      try { fs.copyFileSync(dbFile + ext, copy + ext) } catch { /* 没有就算了 */ }
    }
    return readCopiedDb(copy)
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* ignore */ }
  }
}

function readCopiedDb(copy) {
  const db = new DatabaseSync(copy, { readOnly: true })
  try {
    const rows = db.prepare(
      `SELECT host_key, name, value, hex(encrypted_value) AS ev, CAST(expires_utc AS TEXT) AS expires_utc
       FROM cookies WHERE host_key IN (${HOSTS.map(() => '?').join(',')})`,
    ).all(...HOSTS)
    let version = 0
    try { version = Number(db.prepare("SELECT value FROM meta WHERE key = 'version'").get()?.value) || 0 } catch { /* 老库没有 meta */ }
    return { rows, version }
  } finally {
    db.close()
  }
}

function decryptCookieValue(enc, key, dbVersion) {
  const tag = enc.subarray(0, 3).toString('latin1')
  if (tag !== 'v10' && tag !== 'v11') return null // v20 等新的应用绑定加密读不了
  const nonce = enc.subarray(3, 15)
  const ciphertext = enc.subarray(15, enc.length - 16)
  const authTag = enc.subarray(enc.length - 16)
  const d = createDecipheriv('aes-256-gcm', key, nonce)
  d.setAuthTag(authTag)
  const plain = Buffer.concat([d.update(ciphertext), d.final()])
  // 新版 Chromium（Cookie 库版本 >= 24）在明文前加了 32 字节 host 的 sha256
  const body = dbVersion >= 24 ? plain.subarray(32) : plain
  return body.toString('utf8')
}

function alive(expiresUtc, now) {
  if (!expiresUtc || expiresUtc === '0') return true // 会话 Cookie
  try {
    const ms = Number(BigInt(expiresUtc) / 1000n) - 11644473600000
    return ms > now
  } catch { return true }
}

async function readCookieFromStore(store) {
  const dbs = cookieDbs(store.root)
  if (!dbs.length) return null
  let raw = null
  let locked = false
  let lastError = null
  for (const db of dbs) {
    let parsed
    try {
      parsed = await queryCookies(db.file)
    } catch (e) {
      // 锁住的和真出错的必须分开记：以前一律 continue 掉，最后统一报「没找到登录状态」，
      // 真实原因（比如打包成 exe 后 node:sqlite 不可用）被吞成「没登录」，排查方向全错
      if (e instanceof DoubaoCookieLockedError) locked = true
      else lastError = e
      continue
    }
    if (parsed.rows.some((r) => r.name === 'sessionid')) { raw = parsed; break }
  }
  if (!raw) {
    if (locked) throw new DoubaoCookieLockedError(`${store.label}正在运行，登录数据被它锁住了：请先完全退出${store.label}（托盘图标右键退出）再运行脚本`)
    if (lastError) throw new Error(`${store.label} 的登录数据读取失败：${lastError?.message || lastError}`)
    return null
  }

  const stateFile = path.join(store.root, 'Local State')
  if (!fs.existsSync(stateFile)) throw new Error(`${store.label} 缺少 Local State，无法解出 Cookie 密钥`)
  const localState = JSON.parse(fs.readFileSync(stateFile, 'utf8'))
  const encKey = Buffer.from(localState.os_crypt?.encrypted_key || '', 'base64')
  if (encKey.subarray(0, 5).toString() !== 'DPAPI') throw new Error(`${store.label} 的 Cookie 密钥格式不认识`)
  const key = await dpapiUnprotect(encKey.subarray(5).toString('base64'))

  const byName = new Map()
  let unreadable = 0
  const now = Date.now()
  for (const r of raw.rows) {
    if (!alive(r.expires_utc, now)) continue
    let value = r.value
    if (!value && r.ev) {
      try { value = decryptCookieValue(Buffer.from(r.ev, 'hex'), key, raw.version) } catch { value = null }
    }
    if (value === null || value === undefined) { unreadable += 1; continue }
    const prev = byName.get(r.name)
    if (!prev || r.host_key.length > prev.host.length) byName.set(r.name, { host: r.host_key, value })
  }
  if (!byName.get('sessionid')?.value) {
    throw new Error(unreadable
      ? `${store.label} 的 Cookie 用了新的加密方式读不了，请手动在网页版登录豆包`
      : `${store.label} 里的豆包登录不完整`)
  }
  const cookie = [...byName].map(([n, v]) => `${n}=${v.value}`).join('; ')
  return { label: store.label, cookie }
}

/** 依次从豆包工作 / 豆包 的登录态里找一个能用的 */
export async function readLocalDoubaoCookie() {
  let lastError = null
  for (const store of cookieRoots()) {
    try {
      const found = await readCookieFromStore(store)
      if (found) return found
    } catch (error) { lastError = error }
  }
  if (lastError) throw lastError
  throw new Error('没找到豆包电脑版的登录状态，请先打开豆包电脑版登录')
}

function deviceIds(seed) {
  const h = createHash('sha256').update(`doubao-dev:${seed}`).digest()
  return {
    web_id: '76' + [...h.subarray(0, 8)].map((b) => b % 10).join(''),
    tea_uuid: [...h.subarray(8, 16)].map((b) => b % 10).join('').padEnd(16, '7'),
  }
}

function getSeed() {
  const state = loadState()
  if (state.doubaoSeed) return state.doubaoSeed
  const seed = String(Math.floor(10000000 + Math.random() * 89999999))
  saveState({ doubaoSeed: seed })
  return seed
}

function apiUrl(base, seed) {
  const q = new URLSearchParams({
    ...COMMON_PARAMS, ...deviceIds(seed), device_id: '', region: '', sys_region: '',
  })
  return `${base}?${q}`
}

async function post(url, cookie, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Cookie: cookie,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/plain, */*',
      Referer: 'https://www.doubao.com/pc/agent-explore',
      Origin: 'https://www.doubao.com',
      'User-Agent': CLIENT_UA,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  const text = await res.text()
  try {
    const json = JSON.parse(text)
    if (json && typeof json === 'object') return json
  } catch { /* 非 JSON */ }
  throw new Error(`豆包接口返回无法解析（HTTP ${res.status}）: ${short(text, 80)}`)
}

export async function doubaoStatus(cookie, seed) {
  const body = await post(apiUrl(DETAIL_URL, seed), cookie, { campaign_group_code: CAMPAIGN_GROUP })
  const code = Number(body.code)
  if (code === CODE_LOGIN_INVALID) throw new DoubaoAuthError('豆包登录已失效（Cookie 过期），请重新登录豆包电脑版')
  if (code !== 0) throw new Error(`豆包任务面板返回异常：${short(body.msg ?? body.message ?? '', 60)}（code ${code}）`)
  const data = body.data ?? {}
  const tasks = Array.isArray(data.tasks) ? data.tasks : []
  const task = tasks.find((t) => t?.task_kind === 'daily_signin')
  if (!task) {
    const kinds = [...new Set(tasks.map((t) => t?.task_kind).filter(Boolean))]
    throw new DoubaoNoTaskError('这个豆包账号没有「每日签到」任务（企业/工作账号可能没有这个活动）', { kinds, taskCount: tasks.length })
  }
  const c = task.daily_checkin ?? {}
  return {
    checkedIn: c.checked_in_today === true,
    continuousDays: Number(c.continuous_days) || 0,
    rewardAmount: Number(c.reward?.reward_amount) || 0,
    totalAmount: Number(data.progress?.total_amount) || 0,
  }
}

export async function doubaoCheckin(cookie, seed) {
  const st = await doubaoStatus(cookie, seed)
  if (st.checkedIn) return { state: 'already', ...st }
  const body = await post(apiUrl(CHECKIN_URL, seed), cookie, { scene: CAMPAIGN_GROUP })
  const code = Number(body.code)
  if (code === CODE_LOGIN_INVALID) throw new DoubaoAuthError('豆包登录已失效（Cookie 过期），请重新登录豆包电脑版')
  if (code === CODE_RISK_BLOCKED) throw new DoubaoRiskError('豆包服务端风控拦截（710010702 系统错误）')
  if (code !== 0) throw new Error(`豆包签到失败：${short(body.msg ?? body.message ?? '', 60)}（code ${code}）`)
  const d = body.data ?? {}
  if (d.idempotent === true) return { state: 'already', ...st }
  const credit = Number(d.reward_amount) || st.rewardAmount || undefined
  return { state: 'signed', ...st, credit }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const cdpPort = () => Number(process.env.DOUBAO_CDP_PORT) || 19222

// 客户端每天只在聊天页弹一次签到气泡；弹过就写 localStorage：
//   agent_explore_checkin_bubble_shown_at:<uid>:<scene> = 毫秒时间戳
// 清掉它并刷新页面，气泡才会重新出现（否则刚弹过的那天，兜底找不到「立即签到」按钮）。
const CLEAR_BUBBLE_EXPR = `(() => {
  let n = 0;
  for (const key of Object.keys(localStorage)) {
    if (/^agent_explore_checkin_bubble_shown_at:/.test(key)) { localStorage.removeItem(key); n += 1; }
  }
  return n;
})()`

// 客户端页面里：找「立即签到」按钮 / 判断是不是已经签过
const PROBE_EXPR = `(() => {
  const norm = (e) => (e.textContent || '').replace(/\\s+/g, '');
  const text = document.body ? document.body.innerText : '';
  let btn = [...document.querySelectorAll('button')].find((x) => norm(x) === '立即签到' || (norm(x).includes('立即签到') && norm(x).length < 12));
  if (!btn) {
    const cand = [...document.querySelectorAll('*')].filter((x) => norm(x) === '立即签到' && x.getBoundingClientRect().width > 0);
    if (cand.length) btn = cand[cand.length - 1];
  }
  if (!btn) return { state: /今日已签到|已签到|明日签到|签到成功/.test(text) ? 'signed' : 'none' };
  const r = btn.getBoundingClientRect();
  if (!r.width || !r.height) return { state: 'none' };
  return { state: 'button', x: r.x + r.width / 2, y: r.y + r.height / 2 };
})()`

const VERIFY_EXPR = `(() => {
  const norm = (e) => (e.textContent || '').replace(/\\s+/g, '');
  const text = document.body ? document.body.innerText : '';
  const btn = [...document.querySelectorAll('button')].find((x) => norm(x).includes('立即签到') && norm(x).length < 12);
  if (!btn) return { state: /签到成功|已签到|明日签到/.test(text) ? 'signed' : 'pending' };
  if (/签到失败|风控|系统错误|稍后重试/.test(text)) return { state: 'blocked' };
  return { state: 'pending' };
})()`

async function fetchJson(url, timeoutMs = 1500) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

async function cdpReady(port) {
  try { return Boolean((await fetchJson(`http://127.0.0.1:${port}/json/version`, 1500))?.Browser) } catch { return false }
}

async function isProcessRunning(imageName) {
  const r = await runProcess('tasklist', ['/FI', `IMAGENAME eq ${imageName}`, '/NH'], { timeoutMs: 8000 })
  return r.stdout.toLowerCase().includes(imageName.toLowerCase())
}

function findDoubaoClient(sourceLabel) {
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
  const list = []
  if (sourceLabel !== '豆包') {
    list.push({
      label: '豆包工作', image: 'DoubaoWork.exe',
      exe: path.join(local, 'DoubaoWork', 'Application', 'app', 'DoubaoWork.exe'),
      userData: path.join(local, 'DoubaoWork', 'User Data'),
    })
  }
  if (sourceLabel !== '豆包工作') {
    for (const exe of [
      path.join(local, 'Doubao', 'Application', 'app', 'Doubao.exe'),
      path.join(local, 'Doubao', 'Application', 'Doubao.exe'),
      path.join(local, 'Programs', 'Doubao', 'Doubao.exe'),
    ]) {
      list.push({ label: '豆包', image: 'Doubao.exe', exe, userData: path.join(local, 'Doubao', 'User Data') })
    }
  }
  return list.find((c) => fs.existsSync(c.exe)) || null
}

function connectCdp(wsUrl, timeoutMs = 15_000) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl)
    let seq = 0
    const pending = new Map()
    const timer = setTimeout(() => { try { ws.close() } catch { /* ignore */ } reject(new Error('CDP 连接超时')) }, timeoutMs)
    ws.onopen = () => {
      clearTimeout(timer)
      resolve({
        send(method, params = {}, ms = 15_000) {
          return new Promise((res, rej) => {
            const id = ++seq
            const timer = setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error(`CDP ${method} 超时`)) } }, ms)
            pending.set(id, {
              res: (v) => { clearTimeout(timer); res(v) },
              rej: (e) => { clearTimeout(timer); rej(e) },
            })
            ws.send(JSON.stringify({ id, method, params }))
          })
        },
        close() { try { ws.close() } catch { /* ignore */ } },
      })
    }
    ws.onmessage = (ev) => {
      let msg
      try { msg = JSON.parse(ev.data) } catch { return }
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id); pending.delete(msg.id)
        if (msg.error) p.rej(new Error(msg.error.message || 'CDP error')); else p.res(msg.result)
      }
    }
    ws.onerror = () => { clearTimeout(timer); reject(new Error('CDP WebSocket 连接失败')) }
    ws.onclose = () => { clearTimeout(timer); for (const [, p] of pending) p.rej(new Error('CDP 连接已关闭')); pending.clear() }
  })
}

/** 710010702 兜底：用调试端口拉起客户端（不改登录态），在客户端页面里点「立即签到」 */
async function doubaoCdpCheckin(client, log) {
  const port = cdpPort()
  let launched = false
  let cdp = null
  try {
    if (!(await cdpReady(port))) {
      if (await isProcessRunning(client.image)) return { state: 'running_without_cdp' }
      log(`豆包接口被风控拦截，改用${client.label}客户端点「立即签到」（最多约 1 分钟）…`)
      const child = spawn(client.exe, [
        `--remote-debugging-port=${port}`,
        `--user-data-dir=${client.userData}`,
        '--remote-allow-origins=*',
      ], { detached: true, stdio: 'ignore', windowsHide: false })
      child.unref()
      launched = true
      const deadline = Date.now() + 25_000
      let up = false
      while (Date.now() < deadline) {
        await sleep(800)
        if (await cdpReady(port)) { up = true; break }
      }
      if (!up) return { state: 'start_timeout' }
    }

    // 找聊天页（签到气泡就在聊天页里）
    let target = null
    const tDeadline = Date.now() + 20_000
    while (Date.now() < tDeadline) {
      try {
        const list = await fetchJson(`http://127.0.0.1:${port}/json`, 2000)
        if (Array.isArray(list)) {
          target = list.find((t) => t.type === 'page' && /chat/i.test(t.url || '') && !/background/i.test(t.url || ''))
        }
      } catch { /* 页面还没开好 */ }
      if (target?.webSocketDebuggerUrl) break
      await sleep(800)
    }
    if (!target?.webSocketDebuggerUrl) return { state: 'no_page' }

    cdp = await connectCdp(target.webSocketDebuggerUrl)

    // 之前的诊断/点击可能已经让客户端弹过今天的签到气泡，清掉标记并刷新，让气泡重新出现
    const cleared = await cdp.send('Runtime.evaluate', { expression: CLEAR_BUBBLE_EXPR, returnByValue: true })
    const clearedCount = Number(cleared?.result?.value) || 0
    if (clearedCount > 0) {
      log('重置客户端今日「已弹签到气泡」标记并刷新页面…')
      await cdp.send('Page.enable')
      await cdp.send('Page.reload')
      await sleep(2500)
    }

    // 等「立即签到」按钮出现（气泡是服务端在下发命令后弹出的，给足 45 秒）
    let found = null
    const btnDeadline = Date.now() + 45_000
    while (Date.now() < btnDeadline) {
      const r = await cdp.send('Runtime.evaluate', { expression: PROBE_EXPR, returnByValue: true })
      found = r?.result?.value
      if (found && (found.state === 'button' || found.state === 'signed')) break
      await sleep(800)
    }
    if (!found || found.state === 'none') return { state: 'no_button' }
    if (found.state === 'signed') return { state: 'signed' }

    // 用真实鼠标事件点击（页面要的就是 isTrusted 点击）
    const { x, y } = found
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
    await sleep(120)
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
    await sleep(60)
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })

    const vDeadline = Date.now() + 15_000
    while (Date.now() < vDeadline) {
      await sleep(700)
      const r = await cdp.send('Runtime.evaluate', { expression: VERIFY_EXPR, returnByValue: true })
      const v = r?.result?.value
      if (v?.state === 'signed') return { state: 'signed' }
      if (v?.state === 'blocked') return { state: 'blocked' }
    }
    return { state: 'unconfirmed' }
  } finally {
    if (cdp) cdp.close()
    if (launched) {
      await runProcess('taskkill', ['/F', '/IM', client.image, '/T'], { timeoutMs: 10_000 })
      await sleep(800)
    }
  }
}

export async function runDoubao({ dryRun = false, log = () => {} } = {}) {
  const base = { platform: 'doubao', name: '豆包', unit: '额度' }
  try {
    const { label, cookie } = await readLocalDoubaoCookie()
    const seed = getSeed()
    const today = beijingDayKey()
    const st = await doubaoStatus(cookie, seed)
    const blockedToday = loadState().doubaoBlockedDay === today

    if (dryRun) {
      return {
        ...base, ok: true, outcome: 'dry', points: 0,
        message: st.checkedIn
          ? `今天已签（连续 ${st.continuousDays} 天）`
          : `今天可领 ${st.rewardAmount} 额度（连续 ${st.continuousDays} 天）${blockedToday ? '，但今天已被风控拦截过（710010702）' : ''}`,
        detail: { source: label, ...st },
      }
    }

    if (st.checkedIn) {
      return {
        ...base, ok: true, outcome: 'already', points: 0,
        message: `今天已签过（连续 ${st.continuousDays} 天，今日 +${st.rewardAmount} 额度）`,
        detail: { source: label },
      }
    }

    if (blockedToday) {
      return {
        ...base, ok: false, outcome: 'blocked', points: 0,
        message: '今天已被豆包风控拦截过（710010702），今天不再重复请求（手动点也是同样结果）；过几小时或明天再试',
      }
    }

    try {
      const r = await doubaoCheckin(cookie, seed)
      if (r.state === 'signed') {
        return {
          ...base, ok: true, outcome: 'claimed', points: r.credit || 0,
          message: `签到成功 +${r.credit ?? '?'} 额度（连续 ${r.continuousDays} 天）`,
          detail: { source: label },
        }
      }
      return {
        ...base, ok: true, outcome: 'already', points: 0,
        message: `今天已签过（连续 ${r.continuousDays} 天，今日 +${r.rewardAmount} 额度）`,
        detail: { source: label },
      }
    } catch (error) {
      if (!(error instanceof DoubaoRiskError)) throw error

      // 710010702：接口被风控 → 试着借本机客户端点一下
      const client = findDoubaoClient(label)
      if (!client) {
        saveState({ doubaoBlockedDay: today })
        return { ...base, ok: false, outcome: 'blocked', points: 0, message: '豆包接口返回风控拦截（710010702），且本机没找到豆包客户端程序，无法走客户端兜底；过几小时或明天再试' }
      }
      const cdpRes = await doubaoCdpCheckin(client, log)
      if (cdpRes.state === 'signed') {
        saveState({ doubaoBlockedDay: '' })
        let st2 = st
        for (let i = 0; i < 4; i += 1) {
          await sleep(800)
          try { st2 = await doubaoStatus(cookie, seed); if (st2.checkedIn) break } catch { /* 稍后再查 */ }
        }
        const pts = st2.checkedIn ? st2.rewardAmount : st.rewardAmount
        return {
          ...base, ok: true, outcome: 'claimed', points: pts || 0,
          message: `签到成功 +${pts || '?'} 额度（通过${client.label}客户端点击，连续 ${st2.continuousDays} 天）`,
          detail: { source: label, via: 'cdp' },
        }
      }
      if (cdpRes.state === 'blocked') {
        saveState({ doubaoBlockedDay: today })
        return {
          ...base, ok: false, outcome: 'blocked', points: 0,
          message: '豆包服务端风控拦截（710010702）：在豆包客户端里点「立即签到」也提示「签到失败，请稍后重试」。这是豆包官方对这个账号的临时拦截，手动点也一样；今天别再反复点，过几小时或明天再试',
        }
      }
      if (cdpRes.state === 'running_without_cdp') {
        return {
          ...base, ok: false, outcome: 'blocked', points: 0,
          message: '豆包接口被风控拦截（710010702），需要借客户端点一下，但豆包正在运行（不是脚本拉起的）：退出豆包后重跑脚本，或自己点一下「立即签到」',
        }
      }
      const reasons = {
        start_timeout: '带调试端口拉起豆包客户端超时（可能被杀毒/权限拦了），请手动打开豆包点「立即签到」',
        no_page: '没在豆包客户端里找到聊天页，请手动打开豆包点「立即签到」',
        no_button: '豆包客户端里今天没弹「立即签到」气泡（客户端每天只推一次，今天可能已经弹过或已签过）；可在豆包里自己看一眼签到入口，明天脚本会再试',
        unconfirmed: '已在豆包客户端点了「立即签到」，但页面没给出明确结果，请打开豆包确认一下',
      }
      // 除「客户端正在运行」外，接口层今天确实被风控拦了：记下来，当天不再重复请求
      saveState({ doubaoBlockedDay: today })
      return { ...base, ok: false, outcome: 'blocked', points: 0, message: `豆包接口被风控拦截（710010702），客户端兜底未成功：${reasons[cdpRes.state] || cdpRes.state}` }
    }
  } catch (error) {
    if (error instanceof DoubaoNoTaskError) {
      const kinds = error.detail?.kinds?.length ? `，现有任务：${error.detail.kinds.join('/')}` : ''
      return { ...base, ok: false, outcome: 'no_task', points: 0, message: `${error.message}${kinds}` }
    }
    if (error instanceof DoubaoAuthError) return { ...base, ok: false, outcome: 'auth', points: 0, message: error.message }
    return { ...base, ok: false, outcome: 'error', points: 0, message: `失败：${short(error?.message || error, 120)}` }
  }
}