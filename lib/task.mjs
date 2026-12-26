// Windows 计划任务：每天定时运行（脚本模式和打包后的 exe 模式都支持）
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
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
  if (r.code !== 0) {
    const detail = (r.stderr || r.stdout || '').trim().slice(0, 200)
    // 单文件 exe 模式下进程的写入权限被限制在程序所在目录，
    // 派生的 PowerShell 调计划任务 cmdlet 会被 Windows 拒绝（Access denied）。
    // 这时退一步：在程序目录写一个一键脚本，让用户双击完成设置。
    if (/拒绝访问|Access is denied|UnauthorizedAccess|not authorized/i.test(detail)) {
      const helper = writeTaskHelper(at)
      try { spawn('explorer.exe', [ROOT], { detached: true, stdio: 'ignore' }).unref() } catch { /* 打不开就算了 */ }
      throw new Error(`当前是单文件 exe 模式，Windows 不允许它修改计划任务。已生成「${path.basename(helper)}」并打开了所在目录，双击它就能完成设置。`)
    }
    throw new Error(`安装计划任务失败：${detail}`)
  }
  return at
}

/**
 * 在程序目录写一个「开启自动签到.cmd」。
 * 单文件 exe 自己没有权限注册计划任务，但双击这个脚本可以（它由资源管理器启动）。
 * 脚本内容只用 ASCII，且不写死任何中文路径——目录用 %~dp0，exe 用通配符找。
 */
function writeTaskHelper(at) {
  const file = path.join(ROOT, '开启自动签到.cmd')
  const lines = [
    '@echo off',
    'chcp 65001 >nul',
    'setlocal',
    'if not defined CHECKIN_DIR set "CHECKIN_DIR=%~dp0"',
    'if "%~1"=="" set "AT=09:05"',
    'if not "%~1"=="" set "AT=%~1"',
    'powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "$ErrorActionPreference=\'Stop\'; $dir=$env:CHECKIN_DIR; $at=$env:AT; $exe=(Get-ChildItem -LiteralPath $dir -Filter \'*.exe\' | Select-Object -First 1).FullName; if(-not $exe){ throw \'no exe found\' }; $a=New-ScheduledTaskAction -Execute $exe -Argument \'--silent\' -WorkingDirectory $dir; $t=New-ScheduledTaskTrigger -Daily -At $at; $s=New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 10); Register-ScheduledTask -TaskName \'DailyQuotaCheckin\' -Action $a -Trigger $t -Settings $s -Force | Out-Null; Write-Host (\'OK: task DailyQuotaCheckin installed, runs at \' + $at)"',
    'if errorlevel 1 (',
    '  echo [ERROR] install failed',
    ') else (',
    '  echo [OK] daily task installed',
    ')',
    'pause',
    '',
  ]
  fs.writeFileSync(file, lines.join('\r\n'), 'utf8')
  return file
}

/** 删除计划任务 */
export async function uninstallTask() {
  const script = `Unregister-ScheduledTask -TaskName ${psQuote(TASK_NAME)} -Confirm:$false -ErrorAction SilentlyContinue`
  const r = await runProcess('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { timeoutMs: 30_000 })
  if (r.code !== 0) throw new Error(`删除计划任务失败：${(r.stderr || '').trim().slice(0, 200)}`)
}