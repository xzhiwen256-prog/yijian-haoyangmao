// 图形界面的页面（单页，内联 CSS/JS，不依赖任何外部资源）
// 注意：整体是一个 JS 模板字符串，里面不要出现反引号和 ${ 符号
export const PAGE_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>每日签到 · 一键薅羊毛</title>
<style>
  :root {
    --ink: #101828; --muted: #667085; --line: rgba(16,24,40,.06);
    --green: #16a34a; --green2: #22c55e; --card: #ffffff;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", system-ui, -apple-system, "Segoe UI", sans-serif;
    color: var(--ink); min-height: 100vh;
    background:
      radial-gradient(900px 500px at 8% -10%, rgba(34,197,94,.14), transparent 60%),
      radial-gradient(800px 480px at 100% 0%, rgba(59,130,246,.13), transparent 60%),
      radial-gradient(700px 460px at 50% 110%, rgba(168,85,247,.08), transparent 60%),
      #f6f8fb;
    -webkit-font-smoothing: antialiased;
  }
  .app { width: min(1000px, 100%); margin: 0 auto; padding: 30px 26px 26px; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 22px; }
  .brand { display: flex; align-items: center; gap: 14px; }
  .logo {
    width: 48px; height: 48px; border-radius: 15px; flex: none;
    background: linear-gradient(145deg, #16a34a, #4ade80);
    box-shadow: 0 8px 20px rgba(22,163,74,.28), inset 0 1px 0 rgba(255,255,255,.35);
    display: grid; place-items: center; color: #fff; font-size: 25px; font-weight: 800;
  }
  h1 { margin: 0; font-size: 23px; letter-spacing: .5px; }
  .subtitle { margin: 3px 0 0; color: var(--muted); font-size: 13px; }
  .today-total {
    padding: 9px 16px; border-radius: 999px; font-size: 14px; font-weight: 700;
    background: #ecfdf3; color: #15803d; border: 1px solid #abefc6; white-space: nowrap;
  }
  .today-total.hidden { display: none; }

  .actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 8px; }
  button { font-family: inherit; cursor: pointer; border: 0; }
  button:disabled { cursor: default; opacity: .6; }
  .btn { border-radius: 12px; padding: 12px 26px; font-size: 15px; font-weight: 700; transition: transform .08s ease, box-shadow .15s ease, background .15s ease; }
  .btn:active:not(:disabled) { transform: translateY(1px); }
  .primary {
    color: #fff; background: linear-gradient(135deg, #16a34a, #22c55e);
    box-shadow: 0 8px 20px rgba(22,163,74,.30), inset 0 1px 0 rgba(255,255,255,.25);
  }
  .primary:hover:not(:disabled) { box-shadow: 0 10px 24px rgba(22,163,74,.38); }
  .ghost { color: #344054; background: #fff; border: 1px solid #d0d5dd; box-shadow: 0 1px 2px rgba(16,24,40,.05); }
  .ghost:hover:not(:disabled) { background: #f9fafb; }
  .hint { font-size: 13px; color: var(--muted); display: inline-flex; align-items: center; gap: 8px; min-height: 20px; }
  .spinner {
    width: 14px; height: 14px; border-radius: 50%; flex: none;
    border: 2px solid #d0d5dd; border-top-color: var(--green); animation: spin .8s linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
  .tip { font-size: 12px; color: #98a2b3; margin: 2px 0 20px; }

  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 14px; }
  .card {
    background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 16px 18px;
    box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 10px 24px -10px rgba(16,24,40,.10);
    display: flex; flex-direction: column; gap: 10px;
  }
  .card-top { display: flex; align-items: center; gap: 11px; }
  .badge {
    width: 38px; height: 38px; border-radius: 11px; flex: none; display: grid; place-items: center;
    color: #fff; font-weight: 800; font-size: 17px; box-shadow: inset 0 1px 0 rgba(255,255,255,.3);
  }
  .names { min-width: 0; flex: 1; }
  .name { font-size: 15px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .unit { font-size: 12px; color: var(--muted); margin-top: 1px; }
  .chip { flex: none; font-size: 12px; font-weight: 700; padding: 4px 10px; border-radius: 999px; white-space: nowrap; }
  .chip.ok { background: #ecfdf3; color: #15803d; }
  .chip.neutral { background: #f2f4f7; color: #475467; }
  .chip.warn { background: #fffaeb; color: #b54708; }
  .chip.err { background: #fef3f2; color: #b42318; }
  .chip.notask { background: #f4f3ff; color: #5925dc; }
  .pts { color: #15803d; margin-left: 4px; }
  .msg { font-size: 13px; line-height: 1.6; color: #475467; word-break: break-word; }

  .empty {
    grid-column: 1 / -1; text-align: center; color: var(--muted); padding: 46px 0 40px;
    background: rgba(255,255,255,.6); border: 1px dashed #d0d5dd; border-radius: 16px; font-size: 14px;
  }

  .skipped {
    margin-top: 18px; padding: 13px 16px; border-radius: 14px; background: rgba(255,255,255,.55);
    border: 1px dashed #d0d5dd; display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
  }
  .skipped-title { font-size: 12.5px; color: #667085; font-weight: 700; margin-right: 4px; }
  .skip-chip { font-size: 12px; color: #667085; background: #f2f4f7; border-radius: 999px; padding: 4px 11px; }
  .skipped.hidden { display: none; }

  footer {
    margin-top: 22px; padding-top: 16px; border-top: 1px solid var(--line);
    display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;
  }
  .task-box { display: flex; align-items: center; gap: 10px; font-size: 13.5px; color: #344054; flex-wrap: wrap; }
  .switch { position: relative; width: 40px; height: 23px; flex: none; display: inline-block; }
  .switch input { opacity: 0; width: 0; height: 0; }
  .slider {
    position: absolute; inset: 0; border-radius: 999px; background: #d0d5dd; transition: background .18s ease; cursor: pointer;
  }
  .slider::before {
    content: ""; position: absolute; width: 17px; height: 17px; border-radius: 50%; background: #fff;
    top: 3px; left: 3px; transition: transform .18s ease; box-shadow: 0 1px 3px rgba(16,24,40,.25);
  }
  .switch input:checked + .slider { background: var(--green2); }
  .switch input:checked + .slider::before { transform: translateX(17px); }
  input[type="time"] {
    font-family: inherit; font-size: 13.5px; padding: 4px 8px; border: 1px solid #d0d5dd;
    border-radius: 8px; color: #344054; background: #fff;
  }
  #taskState { color: var(--muted); font-size: 12.5px; margin-left: 4px; }
  .foot-right { display: flex; align-items: center; gap: 16px; }
  .link { background: none; color: #475467; font-size: 13px; padding: 4px 0; border-bottom: 1px solid transparent; }
  .link:hover { color: var(--green); border-bottom-color: var(--green); }

  .modal { position: fixed; inset: 0; background: rgba(16,24,40,.45); display: grid; place-items: center; z-index: 50; padding: 20px; }
  .modal.hidden { display: none; }
  .dialog {
    width: min(820px, 100%); max-height: 82vh; background: #fff; border-radius: 16px;
    box-shadow: 0 24px 60px rgba(16,24,40,.3); display: flex; flex-direction: column; overflow: hidden;
  }
  .dialog-head { display: flex; align-items: center; justify-content: space-between; padding: 14px 18px; border-bottom: 1px solid var(--line); }
  .dialog-head b { font-size: 15px; }
  .dialog pre {
    margin: 0; padding: 14px 18px; overflow: auto; flex: 1; font-size: 12.5px; line-height: 1.65;
    font-family: Consolas, "Cascadia Mono", monospace; color: #344054; white-space: pre-wrap; word-break: break-all;
  }
  .toast {
    position: fixed; left: 50%; bottom: 30px; transform: translate(-50%, 20px); opacity: 0;
    background: rgba(16,24,40,.88); color: #fff; padding: 10px 20px; border-radius: 999px;
    font-size: 13.5px; transition: opacity .2s ease, transform .2s ease; pointer-events: none; z-index: 60; max-width: 80vw;
  }
  .toast.show { opacity: 1; transform: translate(-50%, 0); }
</style>
</head>
<body>
<main class="app">
  <header>
    <div class="brand">
      <div class="logo">✓</div>
      <div>
        <h1>每日签到</h1>
        <p class="subtitle" id="subtitle">正在加载…</p>
      </div>
    </div>
    <div class="today-total hidden" id="todayTotal"></div>
  </header>

  <section class="actions">
    <button class="btn primary" id="btnRun">一键签到</button>
    <button class="btn ghost" id="btnCheck">仅查询状态</button>
    <span class="hint" id="hint"></span>
  </section>
  <p class="tip">自动读取本机已登录的客户端凭据，直接调用各平台官方接口；没装/没登录的平台会自动跳过。签到豆包前请先完全退出豆包客户端；千问办公读不到浏览器 Cookie 时，可把 Cookie 粘贴到 data/qwenwork-cookie.txt。</p>

  <section class="grid" id="results">
    <div class="empty">正在检查本机登录状态…</div>
  </section>

  <section class="skipped hidden" id="skippedBox"></section>

  <footer>
    <div class="task-box">
      <label class="switch"><input type="checkbox" id="taskSwitch"><span class="slider"></span></label>
      <span>每天 <input type="time" id="taskTime" value="09:05"> 自动签到</span>
      <span id="taskState"></span>
    </div>
    <div class="foot-right">
      <button class="link" id="btnLogs">运行日志</button>
      <button class="link" id="btnOpen">数据目录</button>
      <button class="link" id="btnQuit">退出</button>
    </div>
  </footer>
</main>

<div class="modal hidden" id="logModal">
  <div class="dialog">
    <div class="dialog-head">
      <b>运行日志（最近 200 行）</b>
      <span>
        <button class="link" id="btnLogsRefresh">刷新</button>
        <button class="link" id="btnLogsClose" style="margin-left:14px">关闭</button>
      </span>
    </div>
    <pre id="logText">加载中…</pre>
  </div>
</div>

<div class="toast" id="toast"></div>

<script>
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var STYLE = {
    doubao: { c: '#2563eb', t: '豆' }, workbuddy: { c: '#0e9f6e', t: 'W' }, minimax: { c: '#7c3aed', t: 'M' },
    qwenwork: { c: '#615ced', t: '千' },
    trae: { c: '#e5484d', t: 'T' }, dumate: { c: '#3563e9', t: '搭' }, lingxi: { c: '#1f69e0', t: '灵' },
    astudio: { c: '#0891b2', t: 'A' }, lobsterai: { c: '#ea580c', t: '龙' }, qoder: { c: '#0d9488', t: 'Q' },
    codearts: { c: '#be123c', t: '码' }, xiaohuanxiong: { c: '#d97706', t: '熊' }, teleagent: { c: '#0284c7', t: '翼' },
    officeace: { c: '#7c3aed', t: 'O' }
  };
  var STATUS = {
    claimed: ['ok', '已领取'], already: ['ok', '今日已签'], dry: ['neutral', '已查询'],
    no_task: ['notask', '暂无活动'], inactive: ['notask', '暂无活动'], not_yet: ['notask', '未到时间'],
    auth: ['warn', '登录失效'], blocked: ['warn', '风控拦截'], to_claim: ['warn', '待领取'], error: ['err', '失败']
  };

  var lastRun = null;
  var today = '';
  var busy = false;
  var timer = null;
  var taskInfo = { installed: false, time: '09:05' };

  function api(path, opts) {
    return fetch(path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(j.error || ('HTTP ' + r.status)); e.status = r.status; throw e; }
        return j;
      });
    });
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }
  function setBusy(b, label) {
    busy = b;
    $('btnRun').disabled = b; $('btnCheck').disabled = b;
    if (b) {
      var hint = $('hint'); hint.innerHTML = '';
      hint.appendChild(el('span', 'spinner'));
      var s = el('span', '', (label || '正在处理') + '… 已用时 0 秒');
      hint.appendChild(s);
      var t0 = Date.now();
      clearInterval(timer);
      timer = setInterval(function () {
        s.textContent = (label || '正在处理') + '… 已用时 ' + Math.floor((Date.now() - t0) / 1000) + ' 秒';
      }, 1000);
    } else {
      clearInterval(timer); timer = null; $('hint').textContent = '';
    }
  }

  function renderRun(res) {
    lastRun = res;
    if (!res) return;
    var grid = $('results'); grid.innerHTML = '';
    var ran = res.ran || []; var skipped = res.skipped || [];
    if (!ran.length) {
      grid.appendChild(el('div', 'empty', '这台电脑上没有检测到任何已登录的签到客户端。安装并登录对应客户端后再试。'));
    }
    var total = 0; var totalUnit = '';
    ran.forEach(function (r) {
      var st = STYLE[r.platform] || { c: '#475467', t: (r.name || '?').slice(0, 1) };
      var stt = STATUS[r.outcome] || ['err', '失败'];
      var card = el('div', 'card');
      var top = el('div', 'card-top');
      var badge = el('div', 'badge', st.t); badge.style.background = 'linear-gradient(145deg, ' + st.c + ', ' + st.c + 'cc)';
      var names = el('div', 'names');
      names.appendChild(el('div', 'name', r.name));
      names.appendChild(el('div', 'unit', (r.unit || '积分') + ' · 签到'));
      var chip = el('div', 'chip ' + stt[0], stt[1]);
      if (r.outcome === 'claimed' && r.points) {
        chip.appendChild(el('span', 'pts', '+' + r.points + ' ' + (r.unit || '')));
        total += Number(r.points) || 0; totalUnit = r.unit || '';
      }
      top.appendChild(badge); top.appendChild(names); top.appendChild(chip);
      card.appendChild(top);
      card.appendChild(el('div', 'msg', r.message || ''));
      grid.appendChild(card);
    });

    var box = $('skippedBox'); box.innerHTML = '';
    if (skipped.length) {
      box.classList.remove('hidden');
      box.appendChild(el('span', 'skipped-title', '未检测到登录（已跳过）'));
      skipped.forEach(function (r) {
        var chip = el('span', 'skip-chip', r.name);
        if (r.message) chip.title = r.message;
        box.appendChild(chip);
      });
    } else { box.classList.add('hidden'); }

    var tt = $('todayTotal');
    if (!res.dryRun && total > 0) {
      tt.textContent = '今日新到账 +' + total + ' ' + totalUnit;
      tt.classList.remove('hidden');
    } else { tt.classList.add('hidden'); }

    var stamp = res.at ? ('上次' + (res.dryRun ? '查询' : '签到') + '：' + res.at) : '';
    $('subtitle').textContent = today + '（北京时间）  ·  ' + stamp;
  }

  function renderTask(info) {
    taskInfo = info || taskInfo;
    $('taskSwitch').checked = !!taskInfo.installed;
    if (taskInfo.time) $('taskTime').value = taskInfo.time;
    $('taskState').textContent = taskInfo.installed ? ('已开启 · 每天 ' + (taskInfo.time || '09:05') + ' 自动运行') : '未开启自动签到';
  }

  function doRun(dryRun) {
    if (busy) return;
    setBusy(true, dryRun ? '正在查询各平台状态' : '正在签到');
    api('/api/run', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dryRun: !!dryRun })
    }).then(function (res) {
      renderRun(res);
      var claimed = (res.ran || []).filter(function (r) { return r.outcome === 'claimed'; });
      var bad = (res.ran || []).filter(function (r) { return !r.ok; });
      if (dryRun) toast('状态已更新');
      else if (claimed.length) toast('签到成功：' + claimed.map(function (r) { return r.name + ' +' + (r.points || 0); }).join('，'));
      else if (bad.length) toast('有 ' + bad.length + ' 个平台没签上，看看卡片里的提示');
      else toast('今天都已经签过啦');
    }).catch(function (e) {
      if (e.status === 409) { toast('上一次还在运行，请稍候'); }
      else { toast('运行失败：' + e.message); }
    }).then(function () { setBusy(false); });
  }

  function loadState() {
    return api('/api/state').then(function (s) {
      today = s.today || '';
      renderTask(s.task);
      if (s.lastRun) {
        renderRun(s.lastRun);
        if (s.lastRun.day === today) return;
      }
      doRun(true);
    }).catch(function (e) { $('subtitle').textContent = '加载失败：' + e.message; });
  }

  $('btnRun').onclick = function () { doRun(false); };
  $('btnCheck').onclick = function () { doRun(true); };

  $('taskSwitch').onchange = function () {
    var on = this.checked; var self = this;
    var time = $('taskTime').value || '09:05';
    api('/api/task', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: on, time: time })
    }).then(function (info) {
      renderTask(info);
      toast(info.installed ? ('已开启每天 ' + info.time + ' 自动签到') : '已关闭自动签到');
    }).catch(function (e) { self.checked = !on; toast('设置失败：' + e.message); });
  };
  $('taskTime').onchange = function () {
    if (!$('taskSwitch').checked) return;
    var time = this.value || '09:05';
    api('/api/task', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true, time: time })
    }).then(function (info) { renderTask(info); toast('已改为每天 ' + info.time + ' 自动签到'); })
      .catch(function (e) { toast('设置失败：' + e.message); });
  };

  function loadLogs() {
    $('logText').textContent = '加载中…';
    api('/api/logs').then(function (r) { $('logText').textContent = r.text || '（还没有日志）'; })
      .catch(function (e) { $('logText').textContent = '读取失败：' + e.message; });
  }
  $('btnLogs').onclick = function () { $('logModal').classList.remove('hidden'); loadLogs(); };
  $('btnLogsRefresh').onclick = loadLogs;
  $('btnLogsClose').onclick = function () { $('logModal').classList.add('hidden'); };
  $('logModal').onclick = function (e) { if (e.target === this) this.classList.add('hidden'); };

  $('btnOpen').onclick = function () {
    api('/api/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ target: 'data' }) })
      .catch(function (e) { toast('打开失败：' + e.message); });
  };
  $('btnQuit').onclick = function () {
    api('/api/quit', { method: 'POST' }).catch(function () {}).then(function () { window.close(); });
  };

  // 心跳：窗口关掉后服务端会自动退出
  setInterval(function () { fetch('/api/ping', { method: 'POST' }).catch(function () {}); }, 10000);
  window.addEventListener('pagehide', function () { navigator.sendBeacon('/api/bye'); });

  loadState();
})();
</script>
</body>
</html>
`