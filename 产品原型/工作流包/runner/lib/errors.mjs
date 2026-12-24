/**
 * 失败分类：把上游的 error.code / 退出码翻译成人话。
 *
 * 退出码表来自上游 runtime/dist/src/errors.js（实测核对）：
 *   0 成功 / 1 通用错 / 2 参数错 / 66 空结果 / 69 服务不可用(浏览器桥未连)
 *   75 超时或会话占用 / 77 需要登录 / 78 配置错 / 130 中断
 */

export const KINDS = {
  OK: 'ok',
  NEED_EXTENSION: 'need_extension',
  NEED_LOGIN: 'need_login',
  EMPTY: 'empty',
  TIMEOUT: 'timeout',
  BAD_PARAMS: 'bad_params',
  BLOCKED: 'blocked',
  ADAPTER: 'adapter',
  ERROR: 'error',
};

const BY_EXIT = {
  2: { kind: KINDS.BAD_PARAMS, label: '参数不匹配（上游可能改了参数名）' },
  66: { kind: KINDS.EMPTY, label: '没有数据' },
  69: { kind: KINDS.NEED_EXTENSION, label: '需要 Chrome 扩展（浏览器桥接未连接）' },
  75: { kind: KINDS.TIMEOUT, label: '超时或浏览器会话被占用' },
  77: { kind: KINDS.NEED_LOGIN, label: '需要先登录该站点' },
  78: { kind: KINDS.ERROR, label: '配置有问题' },
};

const BY_CODE = {
  BROWSER_CONNECT: { kind: KINDS.NEED_EXTENSION, label: '需要 Chrome 扩展（浏览器桥接未连接）' },
  ADAPTER_LOAD: { kind: KINDS.ADAPTER, label: '适配器加载失败（上游可能改版了）' },
  AUTH_REQUIRED: { kind: KINDS.NEED_LOGIN, label: '需要先登录该站点' },
  LOGIN_WALL: { kind: KINDS.NEED_LOGIN, label: '被登录墙拦住了，需要先登录' },
  TIMEOUT: { kind: KINDS.TIMEOUT, label: '超时' },
  SESSION_BUSY: { kind: KINDS.TIMEOUT, label: '浏览器会话被占用，稍后再试' },
  EMPTY_RESULT: { kind: KINDS.EMPTY, label: '没有数据' },
  ARGUMENT: { kind: KINDS.BAD_PARAMS, label: '参数不匹配（上游可能改了参数名）' },
  SELECTOR: { kind: KINDS.ADAPTER, label: '页面结构变了，适配器需要更新' },
};

/**
 * @param {{code:number, json:any, stderr:string}} res
 * @returns {{kind:string, label:string, detail:string, hint:string}}
 */
export function classify(res) {
  const json = res.json;
  const stderr = (res.stderr || '').trim();

  if (!json) {
    if (res.code === -1) {
      return { kind: KINDS.ERROR, label: '没能启动 OpenCLI', detail: stderr, hint: '检查 OpenCLI 是否安装完整' };
    }
    return { kind: KINDS.ERROR, label: '没有返回可解析的结果', detail: stderr.slice(0, 200), hint: '' };
  }

  if (json.ok === false) {
    const code = json.error?.code || '';
    const hit = BY_CODE[code] || BY_EXIT[res.code] || { kind: KINDS.ERROR, label: '执行失败' };
    return {
      kind: hit.kind,
      label: hit.label,
      detail: (json.error?.message || '').slice(0, 300),
      hint: json.error?.hint || '',
    };
  }

  if (Array.isArray(json.data) && json.data.length === 0) {
    return {
      kind: KINDS.EMPTY,
      label: '返回空列表',
      detail: '',
      hint: '可能是这个站点需要登录，或今天没有内容',
    };
  }

  return { kind: KINDS.OK, label: '正常', detail: '', hint: '' };
}

/** 该不该重试一次（只对瞬时错误重试，不重试参数错/需登录）。 */
export function shouldRetry(kind) {
  return kind === KINDS.TIMEOUT || kind === KINDS.ERROR;
}