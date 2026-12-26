// build/integrity.mjs — 修复产物的 NTFS 强制完整性标签（Mandatory Label）
//
// 为什么需要它（真实故障复盘，别删）：
//   在带沙箱的环境（Codex / AppLocker / WDAC 之类）里构建出来的 exe，
//   会被打上「低完整性级别（Low Mandatory Level）」标签。
//   Windows 创建进程时会把子进程的完整性级别压到「文件标签」的上限，
//   于是双击这个 exe 得到的进程是 Low：它只能写 exe 所在目录树，
//   系统临时目录、用户目录、浏览器 profile 全部 EPERM，
//   浏览器也就连不上 127.0.0.1 上的本机服务 ——
//   表现就是「双击了，但没有任何窗口出现」，而且日志里查不到任何错误。
//
//   同一目录下的 .cmd 不受影响：双击 .cmd 是由系统的 cmd.exe 去执行脚本，
//   cmd.exe 自身的标签是 Medium，脚本文件的标签不会封顶它。
//   这就是「同一个文件夹里 .cmd 能用、.exe 不能用」的全部原因。
//
// 做法：icacls /reset 清掉沙箱留下的额外 ACE，
//       再用 icacls /setintegritylevel M 把标签复位成 Medium。
// 需要 SeRelabelPrivilege（管理员默认有）；没有权限就跳过，不影响构建。
import { spawnSync } from 'node:child_process'

function icacls(args) {
  try {
    return spawnSync('icacls.exe', args, { encoding: 'utf8', windowsHide: true })
  } catch (error) {
    return { status: -1, stdout: '', stderr: String(error?.message || error) }
  }
}

/** 读出文件/目录当前的强制标签，例如 "Low Mandatory Level" / "Medium Mandatory Level" */
export function readIntegrityLabel(target) {
  const r = icacls([target])
  const text = String(r.stdout || '') + String(r.stderr || '')
  const m = text.match(/Mandatory Label\\([^:]+):/i)
  return m ? m[1].trim() : '(未知)'
}

/**
 * 把文件或目录的完整性标签复位成 Medium。
 * @returns {{ok: boolean, label: string, detail: string}}
 */
export function fixIntegrity(target) {
  if (!target) return { ok: false, label: '(无目标)', detail: '没有目标' }
  icacls([target, '/reset'])
  const r = icacls([target, '/setintegritylevel', 'M'])
  const label = readIntegrityLabel(target)
  const ok = r.status === 0 && /^medium/i.test(label)
  const detail = ok
    ? '标签已复位为 Medium'
    : '复位未成功（多半是权限不足）：' + String(r.stderr || r.stdout || '').trim().slice(0, 120)
  return { ok, label, detail }
}
