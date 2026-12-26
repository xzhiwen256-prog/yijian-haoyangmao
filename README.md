# 一键薅羊毛 · 每日额度自动签到

![platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20x64-blue)
![node](https://img.shields.io/badge/node-%E2%89%A522.5-339933)
![license](https://img.shields.io/badge/license-MIT-green)

> 每天自动领 AI 工具送的签到额度：豆包 / WorkBuddy / MiniMax Code / 千问办公 等 14 个平台，Windows 单文件图形界面，下载双击即用、自带 Node 运行时、零依赖。

一键领取 **豆包 / WorkBuddy / MiniMax Code / 千问办公** 每天登录送的额度（签到积分）。
另外会自动检测本机是否登录了 **Trae、百度 DuMate、WPS 灵犀、AStudio、有道 LobsterAI、Qoder、华为 CodeArts、商汤小浣熊、天翼 AI、OfficeAce（华为云）**：装了并登录过对应客户端就顺手一起签，没装就自动跳过（不算失败）。

- 有**图形界面软件** `一键签到.exe`（单文件、双击即用、自带 Node 运行时，别人的电脑不用装任何东西）；也有命令行脚本 `checkin.mjs`。
- 复用本机已登录客户端的凭据，不用重新登录、不保存任何 cookie / token 到日志里。
- 支持双击运行，也支持装成每天自动跑的计划任务。

![界面截图](screenshot.png)

## 💼 服务入口

这个仓库里的东西**开源、免费、自取**。如果你不想自己折腾环境，下面这些可以付费找我做：

| 服务 | 适合谁 | 交付物 |
| --- | --- | --- |
| **OpenCLI 中文增强版 · 代装** | 想用命令行或 AI 抓**自己账号**的数据（小红书、B站、知乎、闲鱼、微博…），但不会配环境 | 解压即用的 Windows 包 + 中文向导 + 一次远程代装 + 出数据为止 |
| **OpenCLI 中文增强版 · 定制适配** | 有官方没做的站点、或者你的流程要固定下来 | 按你的站点写适配器 + 定时任务 + 微信/企微结果推送 + 使用文档 |
| **本项目签到工具 · 私有定制** | 团队内部要统一签到、统一上报 | 换图标换标题、内网自建、定时报表、部署到你们的机器 |

- **只做「你本人 / 你自己团队、已登录的账号」的个人生产力自动化。**
- 不卖账号、不卖 cookie、不做批量注册、不做绕过风控、不做破解付费内容。
- 细节和报价见仓库里的 `上架素材/` 目录；研究报告见 `report/`。

> 📌 **联系方式**：**待补充**（微信 / 邮箱 / 闲鱼）—— 正式发布前请把这一行替换成真实联系方式。

---

## 下载使用

- **普通用户**：到 [Releases](https://github.com/xzhiwen256-prog/yijian-haoyangmao/releases/latest) 下载 `yijian-haoyangmao-v1.1.0.exe`（就是 `一键签到.exe`，GitHub 附件不支持中文文件名，下载后可以自己改名），双击即用（Windows 10/11 x64，**不需要装 Node**）。用法见下面「图形界面版」。
- **没装 Node 但想要「绿色版」**：跑 `node build/build-portable.mjs` 生成 `一键签到-便携版/`（自带 node.exe 的目录版），整个文件夹拷到哪都能用。
- **开发者**：`git clone` 本仓库，用 Node.js 22.5+ 跑 `node checkin.mjs`，或 `cd build && npm install && node build.mjs` 自己重新打包 exe。

## 图形界面版：一键签到.exe（推荐）

**`一键签到.exe`**（约 89 MB，Windows 10/11 x64，从 Releases 下载）是打包好的桌面程序：

- **双击打开** → 弹出「每日签到」窗口（Edge 应用窗口模式，没有地址栏，用系统自带的 Microsoft Edge 渲染）。
- 点 **「一键签到」** 立刻签今天所有平台；点 **「仅查询状态」** 只看不领。每个平台一张卡片：绿色「已领取 +N」/「今日已签」、灰色「已查询」、黄色「登录失效 / 风控拦截」、红色「失败」；没装/没登录的平台收在下方「未检测到登录（已跳过）」里。
- 右下角开关 **「每天 09:05 自动签到」** = 一键安装 Windows 计划任务（时间可改）；开启后关掉窗口也会每天在后台自动签，结果写 `logs/checkin.log`。
- 页面右下「运行日志 / 数据目录 / 退出」；**关掉窗口程序会自动退出**，不留后台进程。
- 数据是便携式的：`data/`（状态）、`logs/`（日志）就放在 exe 旁边。把 `一键签到.exe` 单独拷到别的电脑就能用（自包含，不用带 `lib/` 等其他文件）；`data/` `logs/` 会带上本机记录，给别人时建议删掉。
- 直接拷到别的电脑：如果第一次运行被 Windows SmartScreen 拦住（"Windows 已保护你的电脑"），点「更多信息」→「仍要运行」。
- 命令行参数和脚本版一致，例如 `一键签到.exe --silent`（计划任务用的就是它）、`一键签到.exe --status`、`一键签到.exe --json`、`一键签到.exe --install-task 08:30`。

## 命令行版（需要 Node.js 22.5+）

前置：电脑装有 Node.js 22.5 及以上（脚本用到内置的 `node:sqlite`，本机 Node v24.18 已验证），并已安装、登录要签的客户端（至少上面四个内置平台之一）。

双击 **`一键签到.cmd`**，或在命令行运行：

```
node checkin.mjs
```

也可以运行 `node checkin.mjs --ui` 打开和 exe 一样的图形界面（开发/调试用）。

示例输出：

```
—— 2026-12-21 18:30:04 每日额度签到 ——
✔ MiniMax Code：签到成功：第 1 天，+400 分
· WorkBuddy：今天已签过（连续 18 天，今日 +100 积分，余额 696 积分）
✘ 豆包：……
未检测到登录（已跳过）：Trae、百度 DuMate、WPS 灵犀、AStudio、……
```

- `✔` = 本次领到了；`·` = 今天已签过（或仅查询）；`✘` = 失败（如被风控、登录失效）。
- 最后一行「未检测到登录（已跳过）」列出本机没装/没登录的其它平台，**不算失败**。
- 退出码：`0` 全部正常（或没有可签的平台）；`1` 有已检测到的平台失败。

### 参数

| 命令 | 作用 |
| --- | --- |
| `node checkin.mjs` | 所有平台都领（没登录的自动跳过） |
| `node checkin.mjs doubao minimax` | 只领指定平台（可写 `doubao` / `workbuddy` / `minimax` / `trae` / `qoder` / `灵犀` … 见 `--help`） |
| `node checkin.mjs --status` | 只查今天签没签、可领多少，不实际领取 |
| `node checkin.mjs --json` | 输出 JSON（方便接通知） |
| `node checkin.mjs --silent` | 静默运行，只写日志 |
| `node checkin.mjs --install-task` | 安装每天 09:05 自动运行的计划任务 |
| `node checkin.mjs --install-task 08:30` | 自定义每天运行时间 |
| `node checkin.mjs --uninstall-task` | 删除计划任务 |
| `node checkin.mjs --help` | 帮助 |

## 各平台怎么领的

### 豆包（豆包工作 / 豆包电脑版）

- 凭据来源：`%LOCALAPPDATA%\DoubaoWork\User Data\Default\Network\Cookies`（没有则试 `%LOCALAPPDATA%\Doubao\User Data`），用 Chromium v10 Cookie + Windows DPAPI 解密。
- 接口：`POST /alice/ug/campaign/v3/detail/` 查状态，`POST /alice/ug/campaign/landing/checkin` 领取。
- **运行时豆包客户端要先退出**：客户端运行时会独占锁住 Cookies 库，脚本读不到登录态，会提示「豆包工作正在运行，登录数据被它锁住了：请先完全退出豆包工作（托盘图标右键退出）再运行脚本」。
- **关于 code 710010702（风控）**：豆包给每日首签加了客户端原生签名和环境校验，纯 HTTP 请求可能被拦，返回 `710010702 系统错误`。这时脚本会自动走客户端兜底：
  1. 用调试端口 19222 临时拉起豆包客户端（不改登录态）；
  2. 在聊天页找「立即签到」气泡按钮，用真实鼠标事件点击；
  3. 看页面结果：出现「已签到 / 签到成功」→ 成功；出现「签到失败，请稍后重试 / 系统错误」→ 官方对账号的临时风控，**手动点也是同一结果，别反复点，过几小时或明天再试**；
  4. 客户端若是脚本拉起的，结束会自动关掉（taskkill）。
- 客户端每天只推一次签到气泡（服务端下发命令后弹出），如果当天已经弹过、点过，兜底会提示没找到按钮。此时会在 `data/state.json` 记下 `doubaoBlockedDay`，**当天不再重复请求**，避免加重风控。
- 首次运行会在 `data/state.json` 生成一个随机设备种子 `doubaoSeed`，用来保持设备参数稳定。
- 登录失效：打开豆包工作重新登录。

### WorkBuddy

- 凭据来源：`%USERPROFILE%\.workbuddy\auth\workbuddy-desktop.info`。里面的 `accessToken` 是加密信封（`$wbEncrypted`），脚本借本机 WorkBuddy 自带的 Electron 运行时（`ELECTRON_RUN_AS_NODE=1 WorkBuddy-app.exe`）调用它自己的解密接口，不改任何文件。
- 接口（`https://copilot.tencent.com`）：
  - `POST /v2/billing/meter/checkin-activity-status` 查状态
  - `POST /v2/billing/meter/daily-checkin` 领取
  - `POST /v2/billing/meter/get-user-resource` 查剩余额度（只统计未过期的包）
- 需要本机装有 WorkBuddy 客户端（自动在安装目录 `versions\<版本>\WorkBuddy-app.exe` 里找最新版；也可用环境变量 `WORKBUDDY_EXE` 指定）。
- 登录失效：重新打开并登录 WorkBuddy 桌面端。

### MiniMax Code

- 凭据来源：`%USERPROFILE%\.minimax\auth\prod\cn\mcode-public\auth.json`（和同目录的 `auth-state.json`）。accessToken 约 1 小时过期，脚本会用 refreshToken 自动到 `account.minimax.cn/oauth2/token` 续期并写回这两个文件（写之前会加 `auth.lock.lock` 目录锁，避免和客户端抢写）。
- 接口（`https://agent.minimax.cn`，带 `x-timestamp` / `x-signature` 签名头）：
  - `GET /minimax-cloud/api/v1/signin/status?timezone_id=Asia/Shanghai` 查状态
  - `POST /minimax-cloud/api/v1/signin/claim?timezone_id=Asia/Shanghai` 领取
  - `GET /minimax-cloud/api/v1/credit/details` 核实当天积分是否到账
- 登录失效：打开 MiniMax Code 重新登录。

### 千问办公（QwenWork）

- **国际版 `qwenwork.ai`**：Free 等个人套餐每天送 **200 每日刷新积分**（每日登录赠送，当日有效）；**国内版 `qwenwork.cn`**：2026-11-01 起个人版已取消「每日登录赠分」，每日刷新积分为 0（每月 1 日自动赠 100 积分），脚本对国内版只展示余额，不会产生新到账。
- 没有手动签到按钮：每日积分由服务端按天刷新进钱包。脚本带着登录 Cookie 请求一次 `GET /biz/user/v1/auth/me`、`GET /user/info`，再读 `GET /user/wallets`（`daily_credits.total_balance` 每日刷新积分、`monthly_credits.total_balance` 月度积分、`longterm_credits.total_balance` 长期积分）确认当天到账；`data/state.json` 里的 `qwenwork` 记录当天是否已计过到账，避免同一天重复报「已领取」。
- 凭据来源（按优先级）：
  1. `data/qwenwork-cookie.txt`（手动粘贴，见下）或环境变量 `QWENWORK_COOKIE`；
  2. 本机 Chrome / Edge / Brave / Chromium，或千问办公客户端（`%LOCALAPPDATA%\QwenWork`、`%APPDATA%\QwenWork` 等目录）的 Cookies 库，Windows 下用 DPAPI 解 Chromium `v10 / v11`。
- **读不到 Cookie 时**（新版 Chrome / Edge 的 `v20` 应用绑定加密，或 Edge 正在运行锁住了 Cookie 库）：手动复制一次 Cookie 即可——
  1. 用浏览器打开并登录 `https://qwenwork.ai`（国际版；国内版打开 `https://qwenwork.cn` 同理）；
  2. 按 `F12` 打开开发者工具 → `Network`（网络）→ 刷新页面 → 点任意一条 `/user/` 或 `/biz/` 开头的请求；
  3. 右键该请求 → `Copy`（复制）→ `Copy as cURL (bash)`；
  4. 把整段粘贴保存为项目目录下的 `data/qwenwork-cookie.txt`（整段 cURL，或只留 `Cookie: ...` 一行都行，脚本会自动抠出 Cookie）；
  5. 重跑 `node checkin.mjs qwenwork`。Cookie 过期后重新复制粘贴即可，脚本不会把 Cookie 写进日志。
- 登录失效：重新登录 `qwenwork.ai` 并更新 `data/qwenwork-cookie.txt`；国内版重登 `qwenwork.cn` 后重跑（只更新状态，不会多出积分）。

## 其它平台（自动检测，别人的电脑上有就签）

以下平台不用手动配置：脚本启动时先看本机有没有对应的客户端登录（纯本地读取，不联网），**检测到才去签，检测不到就跳过**，所以拷到任何人的电脑上都能直接用。

| 平台（`id`） | 本机登录从哪来（Windows） | 单位 |
| --- | --- | --- |
| Trae（`trae`） | `%APPDATA%\{Trae CN / TRAE SOLO CN / Trae / TRAE SOLO}\User\globalStorage\storage.json`，或 `~/.trae/cli/auth.json`、`~/.trae-cn/cli/auth.json`、`~/.trae(-cn)/trae-jwt-token` | 积分 |
| 百度 DuMate（`dumate`） | `%APPDATA%\qianfan-desktop-app` 里的 `auth.json` | 积分 |
| WPS 灵犀（`lingxi`） | `%APPDATA%\WPS 灵犀\...\Cookies`（`node:sqlite` 只读） | 智点 |
| AStudio（`astudio`） | `%USERPROFILE%\.acode\...\userdata\astron-session.json` | 积分 |
| 有道 LobsterAI（`lobsterai`） | `%APPDATA%\LobsterAI\` 桌面端本地库（只读） | 积分 |
| Qoder（`qoder`） | Windows 不支持自动读 App 登录，需在 dsh-checkin-all 里配置过个人访问令牌（PAT）才会出现 | 积分 |
| 华为 CodeArts（`codearts`） | dsh-checkin-all 里登录/配置过凭据（OAuth 会自动续期） | 积分 |
| 商汤小浣熊（`xiaohuanxiong`） | dsh-checkin-all 里配置过 `xhx_token` | 积分 |
| 天翼 AI（`teleagent`） | dsh-checkin-all 里配置过 `operationToken` | 积分 |
| OfficeAce 华为云（`officeace`） | dsh-checkin-all 里登录过 | 积分 |

- 实现复用开源项目 [AIcivilization/dsh-checkin-all](https://github.com/AICivilization/dsh-checkin-all)（MIT License），源码原样放在 `lib/vendor/dsh-checkin-all/`（附 `LICENSE`），桥接代码在 `lib/extra.mjs`。
- 如果对方电脑上装过 dsh-checkin-all 并手动配过账号（存在 `~/.dsh/dsh-checkin-all/` 里），这里也能读到并一起签；没配过则只有上面「本机客户端登录」那几种会自动生效。
- 本机（没装这些客户端）实测了：全部正确识别为「未检测到登录（已跳过）」；另外用一份临时的 Trae CLI 假登录验证了「检测到 → 调用接口 → 结果/报错回传」整条链路。其它平台本机无法端到端实测，协议逻辑沿用的是 dsh-checkin-all 已在各平台跑通的代码。

## 每天自动跑（计划任务）

```
node checkin.mjs --install-task          :: 默认每天 09:05
node checkin.mjs --install-task 08:30    :: 自定义时间
node checkin.mjs --uninstall-task        :: 删除
```

- 任务名：`DailyQuotaCheckin`，错过时间（当时没开机）会在开机后当天补跑一次。
- 定时任务是 `--silent` 静默模式，结果写进 `logs/checkin.log`。
- 注意：**定时任务要求到点时豆包工作客户端不在运行**（原因见上）。如果你习惯一直开着豆包工作，可以改成手动在退出豆包后双击 `一键签到.cmd`，或给任务换个时间。

## 目录结构

```
checkin.mjs        入口：参数解析、CLI 输出；exe 不带参数时进入图形界面
lib/common.mjs     公共工具（时间、子进程、DPAPI、状态文件、exe/脚本模式定位根目录）
lib/runner.mjs     平台注册表 + 调度（CLI 和图形界面共用）
lib/task.mjs       Windows 计划任务（安装 / 删除 / 查询，脚本和 exe 模式都支持）
lib/doubao.mjs     豆包：读 Cookie、查状态/签到、CDP 客户端兜底
lib/workbuddy.mjs  WorkBuddy：解密凭据、查状态、签到、余额
lib/minimax.mjs    MiniMax Code：令牌续期、查状态、签到、到账核实
lib/qwenwork.mjs   千问办公：读浏览器/客户端 Cookie（或手动粘贴）、查登录、读钱包确认每日积分
lib/extra.mjs      其它 10 个平台的桥接：本地检测登录 → 调签到 → 没登录就跳过
lib/vendor/dsh-checkin-all/  复用的 dsh-checkin-all（MIT）源码，各平台签到实现
lib/ui.mjs         图形界面的本地服务（127.0.0.1 随机端口；窗口关掉自动退出）
lib/ui-page.mjs    图形界面页面（内联 HTML/CSS/JS，不联网、无外部资源）
一键签到.exe        打包好的图形界面程序（双击即用）
一键签到.cmd        命令行版双击入口（带 pause，方便看输出）
screenshot.png     界面截图
build/             打包工具：build.mjs（esbuild + Node SEA + resedit）、icon.ico
data/state.json    运行状态：doubaoSeed（设备种子）、doubaoBlockedDay（豆包当日风控记录）
logs/checkin.log   每次运行的汇总日志
```

### 重新打包 exe

改了代码后想重新生成 `一键签到.exe`：

```
cd build
npm install
node build.mjs
```

原理：esbuild 把 `checkin.mjs` 和所有 `lib/` 打成一个 `checkin.cjs` → Node 官方的 SEA（单文件可执行）生成 blob → 复制本机 `node.exe` 并注入 blob → resedit 写入图标和版本信息 → 把 PE 子系统改成 GUI（双击不弹黑框）→ **复位产物的 NTFS 完整性标签**（第 6 步，关系到「双击有没有窗口」，务必别删）。

产物约 89 MB，换电脑运行时不需要装 Node。

> 第 6 步为什么必须有：沙箱环境里构建出来的 exe 会带「低完整性级别」标签，双击后进程被降权，浏览器连不上本机服务，界面永远打不开。构建脚本会自动把标签复位成 Medium 并打印当前标签：
>
> ```
> [6/6] 复位完整性标签 …
>   标签已复位为 Medium（当前标签：Medium Mandatory Level）
> ```
>
> 详见下面的「故障复盘」。

## 常见问题

| 现象 | 处理 |
| --- | --- |
| 豆包提示「正在运行，登录数据被它锁住了」 | 托盘退出豆包工作（或豆包电脑版）后再运行 |
| 豆包返回 `710010702` | 豆包官方对账号的临时风控，脚本已尝试客户端兜底；过几小时或明天再试，不要反复点 |
| 豆包提示「豆包客户端里今天没弹『立即签到』气泡」 | 客户端每天只推一次气泡，今天已弹过/已签过；可在豆包里自己看一眼签到入口 |
| 豆包提示登录已失效 | 打开豆包工作重新登录 |
| WorkBuddy 提示登录已失效 | 打开 WorkBuddy 桌面端重新登录 |
| MiniMax 提示登录失效/刷新失败 | 打开 MiniMax Code 重新登录 |
| 千问办公提示「Cookie 是应用绑定加密（v20），脚本读不了」或「Cookie 库被锁住」 | 按上面「千问办公」小节，用 F12 的 `Copy as cURL` 把 Cookie 粘贴到 `data/qwenwork-cookie.txt`；或完全退出 Edge 后重跑 |
| 千问办公（国内版）显示「已查询」、每日刷新积分 0 | 正常：2026-11-01 起国内版个人版已取消每日登录赠分，只有每月 1 日自动赠 100 积分 |
| 千问办公（国际版）提示「每日刷新积分暂为 0」 | 当天额度可能已用完或还没刷新到账，稍后再跑一次；确认登录的是国际版 `qwenwork.ai` 个人/免费套餐 |
| 某个平台显示「未检测到登录（已跳过）」 | 这台电脑没装或没登录该客户端（或凭据已过期），属正常；装了并登录后重跑即可 |
| 其它平台提示 `*_NOT_LOGGED_IN` / 登录过期 | 打开对应客户端重新登录，再运行脚本 |
| 双击 `一键签到.exe` 被 SmartScreen 拦（"Windows 已保护你的电脑"） | 点「更多信息」→「仍要运行」（自己打包、没有数字签名的程序都会有这个提示） |
| 弹窗「智能应用控制已阻止可能不安全的应用」 | Win11 的「智能应用控制」只放行有正规数字签名的程序，且没有「仍要运行」按钮。到 Windows 安全中心 → 应用和浏览器控制 → 智能应用控制 → 关闭；或改用命令行版（需要 Node.js） |
| 双击 exe 后没弹窗口 | ① 确认系统里有 Microsoft Edge（Win10/11 自带）；没有的话会用默认浏览器打开同一个页面。② 界面一片空白、怎么点都没反应 → 多半是 exe 被打上了「低完整性级别」标签，按下面「故障复盘」跑一条命令即可修好 |
| 界面打不开、想知道到底卡在哪 | 看 `logs/ui-open.log`：每次尝试用哪种方式打开浏览器、页面有没有真的被请求到，都记在里面 |
| 想看每次结果 | `logs/checkin.log`，或界面里的「运行日志」，或 `node checkin.mjs --status` |

## 故障复盘：双击 exe 一个窗口都没有（已修）

**现象**：双击 `一键签到.exe` 后进程在跑、127.0.0.1 端口在监听，`/api/state` 返回 200，但**一个窗口都不出现**；同一时刻跑源码模式却一切正常，豆包在 exe 里也读不到登录态。

**真凶**：exe 文件被打上了 NTFS 强制标签 **低完整性级别（Low Mandatory Level）**。

Windows 创建进程时会把子进程的完整性级别压到「文件标签」的上限。标签是 Low，于是双击得到的进程、连同它拉起的 Edge，全都是 Low 身份：

- 只能写 exe 所在目录树 → 系统临时目录、用户目录、`%LOCALAPPDATA%` 全部 `EPERM`；
- 浏览器写不了自己的 profile → 直接以退出码 21 关掉，窗口永远不出现；
- 豆包的 Cookie 临时目录建不出来 → 读不到登录态（源码模式正常、exe 模式失败）。

**为什么同一个文件夹里的 `.cmd` 一直好用**：双击 `.cmd` 是由**系统自带的 `cmd.exe`** 去执行脚本，`cmd.exe` 自身的标签是 Medium，脚本文件的标签不会封顶它。`.exe` 是直接被加载成进程映像，文件标签立刻生效。

**为什么会出现 Low 标签**：在带沙箱的环境（Codex / AppLocker / WDAC 之类）里构建出来的文件，会被沙箱打上 Low 标签并附加额外的沙箱 ACE。仓库目录本身是 Low，新建的文件会**继承**这个标签。

**怎么查**（一眼定位）：

```
icacls 一键签到.exe
```

输出里出现 `Mandatory Label\Low Mandatory Level` 就是这个问题。

**怎么修**（两条命令，需要管理员权限）：

```
icacls "一键签到.exe" /reset
icacls "一键签到.exe" /setintegritylevel M
```

修完双击 exe 就能正常打开界面。已经自动做进 `build/build.mjs` 和 `build/build-portable.mjs`，正常构建不用手动跑。

**改代码时注意**：不要再用「切工作目录 / 换可写路径」这类绕法去掩盖权限问题——真正的开关是文件标签，绕法只会把排查方向带偏（这次就是这样绕了半天才定位到真凶）。

## 声明

- 本项目以 [MIT License](LICENSE) 开源；`lib/vendor/dsh-checkin-all/` 下是 [AIcivilization/dsh-checkin-all](https://github.com/AICivilization/dsh-checkin-all) 的 MIT 源码（附原 LICENSE）。
- 所有签到都通过本机已登录客户端的凭据调用各平台自己的接口完成，不破解、不修改客户端，也不收集上传任何数据（日志只存在本机 `logs/`）。
- 仅供学习交流使用；平台接口改版、客户端更新或风控策略变化都可能导致某个平台失效。请遵守各平台用户协议，不要用于商业或违规用途。