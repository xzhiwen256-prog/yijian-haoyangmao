// build/build.mjs — 把整个项目打包成单个 Windows 程序：一键签到.exe（Node SEA 单文件可执行）
//
// 用法（在 build 目录）：
//   npm install
//   node build.mjs
//
// 步骤：esbuild 打包 → Node SEA 生成 blob → 复制 node.exe → postject 注入 blob
//      → rcedit 换图标 / 版本信息 → 把 PE 子系统改成 GUI（双击不弹黑框）
import { build } from 'esbuild'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as ResEdit from 'resedit'
import { fixIntegrity } from './integrity.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const dist = path.join(here, 'dist')
const outExe = path.join(root, '一键签到.exe')

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', ...opts })
  if (r.status !== 0) throw new Error(`${path.basename(cmd)} 失败（exit ${r.status}）`)
}

fs.rmSync(dist, { recursive: true, force: true })
fs.mkdirSync(dist, { recursive: true })

// 1) 打成一个 CommonJS 文件（只引用 Node 内置模块，零外部依赖）
console.log('[1/6] esbuild 打包 …')
await build({
  entryPoints: [path.join(root, 'checkin.mjs')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  outfile: path.join(dist, 'checkin.cjs'),
  legalComments: 'none',
  logLevel: 'warning',
})

// 2) Node SEA blob
console.log('[2/6] 生成 SEA blob …')
fs.writeFileSync(path.join(dist, 'sea-config.json'), JSON.stringify({
  main: 'checkin.cjs',
  output: 'sea-prep.blob',
  disableExperimentalSEAWarning: true,
}))
run(process.execPath, ['--experimental-sea-config', 'sea-config.json'], { cwd: dist })

// 3) 复制 node.exe 作为基底并注入 blob
console.log('[3/6] 复制 node.exe 并注入 SEA blob …')
if (fs.existsSync(outExe)) fs.rmSync(outExe)
fs.copyFileSync(process.execPath, outExe)
const { inject } = await import('postject')
await inject(outExe, 'NODE_SEA_BLOB', fs.readFileSync(path.join(dist, 'sea-prep.blob')), {
  sentinelFuse: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
})

// 4) 图标 + 版本信息（纯 JS 的 resedit 改 PE 资源，在注入 blob 之后做）
const icoPath = path.join(here, 'icon.ico')
if (fs.existsSync(icoPath)) {
  console.log('[4/6] 写入图标 / 版本信息 …')
  try {
    const exe = ResEdit.NtExecutable.from(fs.readFileSync(outExe), { ignoreCert: true })
    const res = ResEdit.NtExecutableResource.from(exe)
    const ico = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath))
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, 1, 1033, ico.icons.map((i) => i.data))
    try {
      const viList = ResEdit.Resource.VersionInfo.fromEntries(res.entries)
      const vi = viList[0] || ResEdit.Resource.VersionInfo.createEmpty()
      vi.setStringValues({ lang: 1033, codepage: 1200 }, {
        FileDescription: '每日签到 · 一键薅羊毛',
        ProductName: '每日签到',
        InternalName: '每日签到',
        OriginalFilename: '一键签到.exe',
      })
      vi.setFileVersion(1, 1, 0, 0, 1033)
      vi.setProductVersion(1, 1, 0, 0, 1033)
      vi.outputToResourceEntries(res.entries)
    } catch (error) {
      console.warn('  版本信息写入失败（忽略）：' + (error?.message || error))
    }
    res.outputResource(exe)
    fs.writeFileSync(outExe, Buffer.from(exe.generate()))
  } catch (error) {
    console.warn('  图标写入失败（忽略）：' + (error?.message || error))
  }
} else {
  console.log('[4/6] 没有 icon.ico，跳过图标')
}

// 5) 把 PE 头里的 Subsystem 改成 2（WINDOWS_GUI）：双击不弹黑色控制台窗口
console.log('[5/6] 改成 GUI 子系统 …')
const fd = fs.openSync(outExe, 'r+')
try {
  const buf = Buffer.alloc(4)
  fs.readSync(fd, buf, 0, 4, 0x3c)
  const peOff = buf.readUInt32LE(0)
  const subOff = peOff + 4 + 20 + 68
  const sub = Buffer.alloc(2)
  fs.readSync(fd, sub, 0, 2, subOff)
  if (sub.readUInt16LE(0) !== 2) {
    sub.writeUInt16LE(2, 0)
    fs.writeSync(fd, sub, 0, 2, subOff)
  }
} finally {
  fs.closeSync(fd)
}

// 6) 复位产物的完整性标签。
//    沙箱里构建出来的 exe 会带 Low 标签，双击后浏览器连不上本机服务，界面永远打不开。
console.log('[6/6] 复位完整性标签 …')
const fixed = fixIntegrity(outExe)
console.log('  ' + fixed.detail + '（当前标签：' + fixed.label + '）')
if (!fixed.ok) {
  console.warn('  警告：标签没复位成功，这个 exe 双击后可能打不开界面。')
  console.warn('  手动修复命令：icacls "' + outExe + '" /reset && icacls "' + outExe + '" /setintegritylevel M')
}

const mb = (fs.statSync(outExe).size / 1048576).toFixed(0)
console.log(`完成：${outExe}（${mb} MB）`)