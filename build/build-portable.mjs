// build/build-portable.mjs — 打「绿色目录便携包」：解压即用，不需要装 Node.js
//
// 为什么要有它：便携包自带 node.exe，用户机器上没装 Node 也能直接用。
// 注意 node.exe 是可执行文件，它的 NTFS 强制标签会封顶子进程的完整性级别 ——
// 如果它带着「低完整性级别」标签，双击启动器后 node 仍是 Low，
// 浏览器就连不上本机服务、界面打不开。所以这里必须复位标签。
//
// 用法：node build/build-portable.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { fixIntegrity } from './integrity.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const outDir = path.join(root, '一键签到-便携版')

fs.rmSync(outDir, { recursive: true, force: true })
fs.mkdirSync(outDir, { recursive: true })

// 1) 自带 node（用当前这个 node，二进制一致最稳）
fs.copyFileSync(process.execPath, path.join(outDir, 'node.exe'))

// 2) 应用代码
fs.copyFileSync(path.join(root, 'checkin.mjs'), path.join(outDir, 'checkin.mjs'))
fs.cpSync(path.join(root, 'lib'), path.join(outDir, 'lib'), { recursive: true })

// 3) 启动器（纯 ASCII：Windows 批处理里放中文容易出编码问题）
const launcher = [
  '@echo off',
  'chcp 65001 >nul',
  'setlocal',
  'set "HERE=%~dp0"',
  'if exist "%HERE%node.exe" goto bundled',
  'where node >nul 2>nul',
  'if errorlevel 1 goto nonode',
  'node "%HERE%checkin.mjs" %*',
  'goto done',
  ':bundled',
  '"%HERE%node.exe" "%HERE%checkin.mjs" %*',
  'goto done',
  ':nonode',
  'echo [ERROR] node.exe not found. Keep node.exe in the same folder as this file.',
  'pause',
  'exit /b 2',
  ':done',
  'set "RC=%ERRORLEVEL%"',
  'if "%~1"=="" pause',
  'exit /b %RC%',
  '',
].join('\r\n')
fs.writeFileSync(path.join(outDir, '一键签到.cmd'), launcher, 'utf8')

// 4) 说明（刻意不用反斜杠：JS 字符串里反斜杠会被当成转义符吃掉）
const readme = [
  '每日签到 · 一键薅羊毛（便携版）',
  '',
  '用法：',
  '  1. 把整个文件夹解压到任意目录（路径含中文也可以）',
  '  2. 双击「一键签到.cmd」→ 打开图形界面，点「一键签到」',
  '',
  '命令行用法：',
  '  一键签到.cmd              打开图形界面',
  '  一键签到.cmd --status     只查今天签没签',
  '  一键签到.cmd --silent     静默签到（给计划任务用）',
  '  一键签到.cmd --json       输出 JSON',
  '',
  '每天自动签到：',
  '  在界面里打开「每天 09:05 自动签到」开关即可。',
  '  如果提示权限不足，用同目录下的「开启自动签到.cmd」双击完成设置。',
  '',
  '数据与日志都在本文件夹的 data 与 logs 两个子文件夹里，删掉即可重置。',
  '',
].join('\r\n')
fs.writeFileSync(path.join(outDir, '使用说明.txt'), readme, 'utf8')

// 5) 复位完整性标签：node.exe 是可执行文件，标签低会让整个界面打不开
console.log('复位完整性标签 …')
for (const target of [path.join(outDir, 'node.exe'), outDir]) {
  const r = fixIntegrity(target)
  console.log('  ' + path.basename(target) + ' → ' + r.detail + '（当前标签：' + r.label + '）')
}

const mb = (fs.statSync(path.join(outDir, 'node.exe')).size / 1048576).toFixed(0)
console.log('完成：' + outDir + '（node.exe ' + mb + ' MB）')