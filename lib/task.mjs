// Windows 计划任务：每天定时运行（脚本模式和打包后的 exe 模式都支持）
import path from 'node:path'
import { IS_SEA, ROOT, runProcess } from './common.mjs'

export const TASK_NAME = 'DailyQuotaCheckin'

function psQuote(s) {
  return `'${String(s).replace(/'/g, "''")}'`
}

/** 查询计划任务：返回 { installed, time } */
export async function taskStatus() {
  const script = [
    `$t = Get-ScheduledTask -TaskName ${psQuote(TASK_NAME)} -ErrorAction SilentlyContinue`,
    `if ($t) { $tr = ($t.Triggers | Select-Object -First 1); Write-Output ('ON|' + $tr.StartBoundary) } else { Write-Output 'OFF' }`,
  ].join('; ')
  const r = await runProcess('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { timeoutMs: 20_000 })
  const out = (r.stdout || '').trim()
  if (out.startsWith('ON')) {
    const m = out.match(/T(\d{2}):(\d{2})/)
    return { installed: true, time: m ? `${m[1]}:${m[2]}` : '' }
  }
  return { installed: false, time: '' }
}

/** 安装 / 更新每天自动运行的计划任务，返回 'HH:MM' */
export async function installTask(time) {
  if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error(`时间格式不对：${time}（应为 HH:MM）`)
  const [h, m] = time.split(':').map((x) => String(Number(x)).padStart(2, '0'))
  const at = `${h}:${m}`
  const exe = process.execPath
  // 脚本模式：node.exe "checkin.mjs" --silent；exe 模式：一键签到.exe --silent
  const execute = exe
  const argument = IS_SEA ? '--silent' : `"${path.join(ROOT, 'checkin.mjs')}" --silent`
  const script = [
    `$action = New-ScheduledTaskAction -Execute ${psQuote(execute)} -Argument ${psQuote(argument)} -WorkingDirectory ${psQuote(ROOT)}`,
    `$trigger = New-ScheduledTaskTrigger -Daily -At ${psQuote(at)}`,
    `$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 10)`,
    `Register-ScheduledTask -TaskName ${psQuote(TASK_NAME)} -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null`,
  ].join('\n')
  const r = await runProcess('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { timeoutMs: 30_000 })
  if (r.code !== 0) throw new Error(`安装计划任务失败：${(r.stderr || r.stdout || '').trim().slice(0, 200)}`)
  return at
}

/** 删除计划任务 */
export async function uninstallTask() {
  const script = `Unregister-ScheduledTask -TaskName ${psQuote(TASK_NAME)} -Confirm:$false -ErrorAction SilentlyContinue`
  const r = await runProcess('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { timeoutMs: 30_000 })
  if (r.code !== 0) throw new Error(`删除计划任务失败：${(r.stderr || '').trim().slice(0, 200)}`)
}