# OpenCLI 中文增强版 · 可行性验证报告

> 验证日期：2026-12-24（初版）／**2026-12-25 补充第 12 章：安装向导已实现并实跑通过**
> 验证机：Windows 11　|　全部结论均为本机实跑得出，标注「实测」的数据均附复现命令
> 上游：<https://github.com/jackwener/OpenCLI>（npm 包 `@jackwener/opencli`）
>
> **数字口径统一说明**：`cli-manifest.json` 是预编译清单（**1277 条**），`opencli list` 报的是运行时注册总数（**1348 条**），两者不是版本差异。对外文案统一写「**1300+ 条命令 / 176 个站点**」，不要写死单一数字。

---

## 0. 一句话结论

**能做，但不要做「单文件 exe」。** 正确的产品形态是「**绿色目录便携包 + 中文启动器 + 一键向导**」——本机已实跑通：1348 条命令全部加载、Chrome 扩展连上、实时抓到 HackerNews 与 B 站榜单数据。

单文件 exe 走不通，**且不是我们能力问题，是上游架构决定的**（详见第 5 章根因）。

---

## 1. 结论速览

| 维度 | 结论 | 依据 |
|---|---|---|
| 上游功能是否可用 | ✅ 完全可用 | 实测 1348 命令、176 站点、实时数据抓取成功 |
| 浏览器桥接是否可用 | ✅ 可用 | 扩展 v1.0.29 已装用户 Chrome，daemon 端口 19825，内存 55.2MB |
| 用户适配器覆盖层是否可用 | ✅ 可用 | `adapter init` → `list --site` 返回 total:1，命令已注册 |
| 单文件 exe（pkg / bun） | ❌ 不可行 | 两条路线均实测失败，且根因在上游代码 |
| 「绿色目录 + 启动器」便携包 | ✅ **可行（推荐路线）** | 已产出 114.4MB / 3726 文件的可运行原型 |
| 上游是否已发 Windows 桌面版 | ❌ 没有 | Releases 只发扩展 zip；作者只有 macOS(Kaze) 与 Android(DSH-Android) |
| 中文站点覆盖度 | ✅ 很够用 | 176 站点中 71 个直接面向中国市场 |
| 闭源商业化可行性 | ✅ 可行 | Apache-2.0，允许闭源再分发（保留声明即可） |
| 建议 | 🟢 **立项，但先卖服务再发产品** | 见第 8、11 章 |

---

## 2. 验证环境（实测）

| 项 | 实测值 |
|---|---|
| 操作系统 | Windows 11（10.0.26300 x64） |
| Node.js | **v24.18.0**（上游要求 `>=20.18.1` ✓） |
| npm | 11.16.0，registry = registry.npmmirror.com |
| Chrome | **159.0.8154.113**（另有 Edge 在跑，用户日常标签页在 Edge） |
| npm 包 | `@jackwener/opencli` **v2.2.0**，Apache-2.0，unpackedSize 10.4MB，engines node>=20.18.1 |
| 上游仓库 | `jackwener/OpenCLI` **33,763 ★**，Apache-2.0（2026-12-24 实测） |
| 磁盘剩余 | 61.9 GB |

---

## 3. OpenCLI 是什么（实测架构）

不是「把网页变成 API」的服务端 SaaS，而是**装在你自己 Chrome 上的本地命令行**：

```
opencli CLI ──HTTP/WS──> 本地 daemon (127.0.0.1:19825, ~55MB) ──CDP──> Chrome 扩展 ──> 你的已登录标签页
```

- **CLI**：`opencli list` 列出 **1348 条命令**，覆盖 **176 个站点适配器**（`opencli --help` 与 `cli-manifest.json` 去重一致）。
- **daemon**：本地进程，实测 pid 40152 / 端口 19825 / 内存 55.2MB / `daemonVersion: 2.2.0`。
- **扩展**：Chrome Web Store 官方版 **v1.0.29**，ID `ildkmabpimmkaediidaifkhjpohdnifk`，MV3，权限含 `debugger/tabs/cookies/activeTab/alarms/storage/tabGroups/downloads`，host_permissions `<all_urls>`。
- **用户适配器覆盖层**：`~/.opencli/clis/` 优先于包内置 `clis/`；`adapter eject` 把官方适配器拷到本地改，`adapter reset` 退回官方基线。

### 中文站点覆盖（实测统计）

176 个站点中，**71 个直接面向中国市场**：12306、1688、一亩三分地、36kr、BOSS直聘、超星、中国知网、携程、DeepSeek、大众点评、懂车帝、豆瓣、豆包、抖音、东方财富、Flomo、Gitee、全国人大法律库、中国政府网、瓜子、红果短剧、活动行、虎扑、京东、闲鱼、即刻、即梦、掘金、贝壳、Kimi、Linux.do、脉脉、幕布、牛客、OpenHarmony、ONES、拼多多、中国电招、夸克、千问、小红书、新浪博客、新浪财经、什么值得买、淘宝、通达信、腾讯地图、同花顺、百度贴吧、头条、uniCloud、V2EX、万方、微信视频号、微博、微信、微信读书、闲鱼(goofish)、小鹅通、小红书、小宇宙、雪球、腾讯元宝、有道、知乎、知识星球。

另有国内团队的海外域名站点：minimax、manus、rednote、trip、tiktok、aibase。

---

## 4. 实测通过清单

| 能力 | 实测命令 | 结果 |
|---|---|---|
| CLI 可执行 | `opencli --version` | ✅ `2.2.0` |
| 命令总览 | `opencli list` | ✅ `{"total":1348}`（默认 JSON、每页 25 条） |
| 站点总数 | `opencli adapter status` | ✅ `builtinSites: 178`（含 `_shared` 等非站点目录，去重后 176） |
| 扩展桥接 | `opencli daemon status` | ✅ `extensionConnected: true`，`extensionVersion 1.0.29`，`contextId hak5c6sv` |
| 健康检查 | `opencli doctor` | ✅ 返回 `ok`/`issues[]` 结构（首次调用时扩展尚未握手，8.2s 超时后重试即恢复） |
| 实时数据（海外） | `opencli hackernews top --limit 3` | ✅ 返回真实条目（"Neutrino-2: Frontier 26B Reasoning in 4.8 GB" score 133 等） |
| 实时数据（国内） | `opencli bilibili ranking --limit 3` | ✅ 返回 B 站实时榜单（"《万家一巷》第一回｜一根面，三百里" 等） |
| 浏览器原语 | `opencli browser open/state/click/type/...` | ✅ 30+ 原语；实测打开 example.com 并取回真实 DOM 快照 |
| 用户适配器 | `opencli adapter init zhtest/ping` → `list --site zhtest` | ✅ `{"total":1}`，命令 `zhtest ping` 已注册 |
| 覆盖层状态 | `opencli adapter status` | ✅ 正确区分 builtin / custom override |
| 其它命令 | `profile list|rename|use`、`daemon restart|status|stop`、`auth refresh|status`、`convention-audit` | ✅ 均可用 |

> 注：**未装扩展时 `hackernews top` 会静默返回 `{"ok":true,"data":[]}`**（不报错）。这是一次性搭售体验的坑——必须在向导里做成「装完扩展先跑一次冒烟测试，有数据才算装好」。
### 4.1 关键修正（2026-12-25 实测）：311 条命令**不需要** Chrome 扩展

扫描 `cli-manifest.json` 的 `browser` 字段：

| 项 | 实测值 |
|---|---|
| manifest 条目 | 1277 |
| 其中 `browser: false`（**不需要 Chrome 扩展**） | **311 条，覆盖 81 个站点** |
| 需要扩展（`browser: true`） | 966 条 |

已实跑出真实数据的**免扩展中文命令**：

| 命令 | 实测结果 |
|---|---|
| `toutiao hot --limit 2` | ✅ 今日头条热榜（hot_value 17,675,009） |
| `v2ex hot --limit 2` | ✅ V2EX 热榜 |
| `juejin hot --limit 2` | ✅ 掘金热榜 |
| `nowcoder hot --limit 2` | ✅ 牛客热榜 |
| `eastmoney quote 600519` | ✅ 贵州茅台 1526.75 |
| `sinafinance news --limit 2` | ✅ 7×24 快讯 |
| `weread ranking --limit 2` | ✅ 微信读书榜（三体全集…） |
| `ths hot-rank --limit 2` | ✅ 同花顺热榜 |
| `12306 stations 绵阳` | ✅ 车站码表 |
| `1point3acres hot` | ❌ 站点自身返回 HTTP 403（非扩展问题） |

**这条数据改变产品设计**：

1. **Chrome 扩展从「必需品」降级为「增强件」**——装完扩展 1300+ 条，不装也有 311 条。
2. **上架话术要改**：别把「必须装 Chrome 插件」当门槛讲，那会吓退人；应讲「**装完就有 311 条免插件命令可用，插件是解锁更多**」。
3. **安装向导的冒烟测试优先跑 `toutiao hot`**（免扩展、免登录、国内可达），即使插件没装也能当场证明产品可用。

**另一条必须写进实现的规则**：`manifest` 里标了 `positional: true` 的参数是**位置参数**。实测 `12306 stations 绵阳` 成功，`12306 stations --keyword 绵阳` 报 `commander.unknownOption` exit 2。编排器拼命令必须读 `args`，不能统一拼 `--name value`。

---

## 5. 打包可行性：三路线实测

### 5.1 路线 A：`yao-pkg/pkg` —— ❌ 失败

```
npx pkg <entry> --targets node22-win-x64 --output opencli.exe
→ 78,157,031 字节 exe
→ SyntaxError: Identifier '__dirname' has already been declared
→ ReferenceError: module is not defined in ES module scope
```

**根因**：`@jackwener/opencli` 的 `package.json` 是 `"type": "module"`，全量 ESM。pkg 的快照机制与 ESM 不兼容。

### 5.2 路线 B：`bun build --compile` —— ❌ 失败

```
npx bun build --compile --outfile opencli-bun.exe <entry>
→ 编译成功：bundle 201 modules，164,538,880 字节 exe
→ error: Could not find package.json above B:\~BUN\root\opencli-bun.exe
    at findPackageRoot (B:/~BUN/root/opencli-bun.exe:448:13)
```

### 5.3 真正的根因（这才是关键）

OpenCLI 用**从自身文件路径向上找 package.json** 的方式定位自己的资源：

```js
// dist/src/package-paths.js
export function findPackageRoot(startFile, fileExists = fs.existsSync) {
    let dir = path.dirname(startFile);
    while (true) {
        if (fileExists(path.join(dir, 'package.json'))) return dir;
        ...
        throw new Error(`Could not find package.json above ${startFile}`);
    }
}

// dist/src/main.js:28
const BUILTIN_CLIS = path.join(findPackageRoot(__filename), 'clis');
```

- bun 编译后，`__filename` 变成虚拟路径 `B:\~BUN\root\opencli-bun.exe`，其上不存在 `package.json` → 抛错。
- 往上找的还有 `cli-manifest.json`（1.14MB）、`clis/`（1417 个文件 / 7.25MB）、`skills/`。

**我逐个核过了全部 `OPENCLI_*` 环境变量**（`OPENCLI_CONFIG_DIR`、`OPENCLI_CACHE_DIR`、`OPENCLI_CDP_ENDPOINT`、`OPENCLI_WINDOW`… 共 24 个），**没有任何一个能覆盖包根目录或适配器目录**。所以「把适配器塞进 exe」这条路必须改上游代码——而改上游就意味着分叉（报告结论：改协议必然引发 fork）。

### 5.4 路线 C：便携目录 + 启动器 —— ✅ **成功（推荐）**

结构：

```
OpenCLI-zh/
├── opencli-zh.cmd          ← 启动器（纯 ASCII，规避 cmd 代码页问题）
├── node.exe                ← 便携 Node（88.2MB）
└── runtime/                ← 包根（package.json 的 name 必须是 @jackwener/opencli）
    ├── package.json
    ├── dist/src/           ← OpenCLI 全部 JS
    ├── clis/               ← 178 个内置站点适配器
    ├── cli-manifest.json   ← 1.14MB
    ├── LICENSE
    └── node_modules/       ← 8 个运行时依赖及其传递依赖
```

启动器内容：

```bat
@echo off
setlocal
set "HERE=%~dp0"
"%HERE%node.exe" "%HERE%runtime\dist\src\main.js" %*
exit /b %ERRORLEVEL%
```

**为什么能跑通**：`findPackageRoot(__filename)` 从 `runtime/dist/src/main.js` 往上走到 `runtime/`，命中 `runtime/package.json` → 返回 `runtime` → `clis/`、`cli-manifest.json` 全部就位。

**实测体积**：**114.4 MB / 3726 个文件**（node.exe 88.2MB + runtime 26.1MB）。

**实测结果**（用这个便携包跑）：

| 测试 | 结果 |
|---|---|
| `--version` | ✅ `2.2.0` |
| `list` | ✅ `total: 1348` |
| `daemon status` | ✅ daemon 2.2.0 / 扩展 1.0.29 已连 / 内存 55.2MB |
| `hackernews top --limit 3` | ✅ 实时数据 |
| `bilibili ranking --limit 3` | ✅ 实时数据 |
| `adapter init` + `list --site` | ✅ 用户适配器注册成功 |

原型已在 `产品原型/OpenCLI-zh/`，构建脚本在 `产品原型/build.js`（可一键复现）。

### 5.5 路线对比

| 路线 | 产物 | 结果 | 结论 |
|---|---|---|---|
| A. pkg 单文件 | 78.2MB exe | ❌ 运行即崩（ESM） | 放弃 |
| B. bun 单文件 | 164.5MB exe | ❌ 找不到包根 | 放弃（体积还比方案 C 大 50%） |
| **C. 便携目录 + 启动器** | **114.4MB 目录** | ✅ **全功能实测通过** | **采用** |
| D. Electron 托盘壳 | ~150–200MB | 未实测 | 可作为下一阶段外壳，但**内层仍是 C 方案**，不改变结论 |
| E. NSIS/Inno 装包 | 安装后 ≈ C | 未实测 | 可选：把 C 打成 `setup.exe`，提升「像正规软件」的观感 |

> 结论：**「双击一个 exe 就用」不是可达的**；可达的是「双击一个文件夹里的启动器就用」，或把 C 方案用安装器包装成 `setup.exe`。这恰恰是**我们相对上游的差异化落点**（上游连 CLI 二进制都没有）。

---

## 6. 上游现状与我们的空位

### 6.1 上游 Releases 只发扩展，不发 CLI（实测）

| Release | 日期 | 资产 | 下载量 |
|---|---|---|---|
| v2.2.0 | 2026-12-22 | `opencli-extension-v1.0.29.zip`（75,856 B） | 2,810 |
| v2.1.0 | 2026-12-09 | `opencli-extension-v1.0.28.zip` | 21,855 |
| v2.0.3 | 2026-11-07 | `opencli-extension-v1.0.27.zip` | 36,340 |

**没有任何 .exe / 打包 CLI**。用户今天必须自己装 Node + `npm i -g @jackwener/opencli` + 手动装扩展。

### 6.2 作者的其他项目（同一人 jackwener，2026-12-24 实测）

| 仓库 | ★ | 许可证 | 说明 |
|---|---|---|---|
| OpenCLI | 33,763 | Apache-2.0 | 主角 |
| wx-cli | 4,042 | Apache-2.0 | 微信本地数据 CLI |
| xiaohongshu-cli | 2,815 | **无 LICENSE** | ⚠ 保留全部权利，不可再分发 |
| twitter-cli | 3,118 | Apache-2.0 | |
| bilibili-cli | 1,218 | Apache-2.0 | |
| DSH-Android | 1,251 | Apache-2.0 | 安卓端 App |
| boss-cli | 1,098 | **无 LICENSE** | ⚠ |
| rdt-cli | 549 | **无 LICENSE** | ⚠ |
| Kaze | 441 | **无 LICENSE** | macOS 浏览器 + Agent（**只有 macOS**） |
| tg-cli / discord-cli | 303 / 146 | Apache-2.0 | |
| xhs-cli | 727 | **无 LICENSE** | ⚠ |
| OpenCLI-Hub | 7 | **无 LICENSE** | 插件目录（只有 7★，无支付层） |

**空位非常清晰**：
1. 上游**没有 Windows 桌面版**（Kaze 是 macOS，DSH-Android 是安卓）。
2. 上游**没有中文安装向导**，中国用户门槛 = 装 Node + 装扩展 + 记命令。
3. `xiaohongshu-cli` 等热门周边仓库**无许可证**，上游自己也因此把适配器内嵌进 OpenCLI（Apache-2.0）——说明作者是懂许可证的，我们的做法要跟他一致。

### 6.3 许可证结论（可闭源）

- `@jackwener/opencli` npm 包 + 其内嵌 `clis/` 适配器 = **Apache-2.0** → ✅ 允许闭源再分发，只需保留 LICENSE 与版权声明。
- ⚠️ **不要直接搬 `xiaohongshu-cli` / `xhs-cli` / `weibo-cli` / `boss-cli` / `rdt-cli` 的代码**（无 LICENSE = 保留全部权利）。我们要写中文适配器就自己写，或只复用 OpenCLI 包内已授权的那份。
- ⚠️ 上游的适配器注释里提到过 `DimensionDev/Holoflows-Kit`（AGPL-3.0）——上游是 **clean-room 重写**而非复制。我们写中文适配器也要守同一条线：**只写自己的，不复制 AGPL 代码**。

---

## 7. 环境级坑（必须写进产品设计）

### 7.1 junction 创建 EPERM（本机踩到）

`opencli` 每次启动都会尝试把宿主包软链到 `~/.opencli/node_modules/@jackwener/opencli`，失败会打警告（不致命，但每次命令都刷屏）。

本机实测**同一份 node.exe（SHA-256 完全一致）**：

| node.exe 所在路径 | 创建 junction |
|---|---|
| `C:\Program Files\nodejs\node.exe` | ✅ OK |
| `C:\Users\Colin\ocdiag\node.exe` | ✅ OK |
| `C:\Users\Colin\<70 字符路径>\node.exe` | ✅ OK |
| `…\Desktop\个人项目\一键薅羊毛\report\build\oc-pkg\OpenCLI-zh\node.exe` | ❌ **EPERM** |

差异**与二进制无关、与路径长度无关**（114 字符路径仍 OK），表现为受限令牌：**该路径下 node.exe 同时无法创建 junction，也无法在 `~/.opencli/clis/` 下 mkdir**（`adapter init` 直接 EPERM 失败）。换工作区外的 node.exe 后，两件事立刻恢复正常。

**产品对策（三条都要做）**：
1. 安装目录必须是 **ASCII 短路径**，推荐 `%LOCALAPPDATA%\OpenCLI-zh`（实测该形态可用）。
2. 安装器**预置真实目录副本**到 `~/.opencli/node_modules/@jackwener/opencli`，不依赖 junction。
3. 启动器**先自检**：能否建 junction → 不能就用副本模式，并静默/友好提示，不要把上游的英文警告刷给用户。

### 7.2 扩展必须用户手动装一次

Chrome 159 已移除 `--load-extension`（实测加 `--disable-features=DisableLoadExtensionCommandLineSwitch` 也无效），只能走 Chrome 商店手动点「添加至 Chrome」。**无法静默随包分发** → 这正是我们做「一键诊断 + 可视化向导」的入口。

### 7.3 扩展未装时静默空结果

见第 4 章注解。向导必须包含冒烟测试。

### 7.4 上游版本更新会清空本地覆盖

`fetch-adapters.js` 的稀疏同步策略：官方站点有更新时，**直接删掉本地覆盖**、回退到包内基线。我们的中文适配包如果与官方站点同名（覆盖官方），升级上游后会失效 → **中文增强包应尽量用「独立站点名」（如 `zh-jd`）而不是覆盖官方同名站点**，或做好版本自愈。

---

## 8. 产品设计建议

### 8.1 三件套差异化（对应三个痛点）

| # | 差异化 | 解决谁的痛点 | 落地方式 |
|---|---|---|---|
| ① | **中文站点适配包** | 想要但官方没适配的站 | 独立站点名 + `~/.opencli/clis/` 覆盖层 |
| ② | **免安装 Windows 包 + 中文向导** | 不会装 Node、不会装扩展 | 便携包 + 一键诊断 + 可视化引导 |
| ③ | **微信/企微通知出口** | 跑完要知道结果 | 自建推送脚本，接 CLI 的 JSON 输出 |

### 8.2 三档 SKU（建议定价，需你拍板）

| 档 | 形态 | 交付 | 建议价 |
|---|---|---|---|
| **基础版** | 一次性工具包 | 便携包 + 安装向导 + 首批 10 个中文站点适配器 + 30 天更新 | ¥68 |
| **专业版** | 工具 + 适配器包 | 上表 + 50 个中文站点适配器 + 微信/企微通知 + 优先答疑（7×12，24h 内响应） | ¥268 |
| **定制版** | 服务 | 按你的站点/流程做适配 + 部署 + 文档 + 1v1 培训（2 次） | ¥1500 起 |

> 定价是**我们的商业决策**，不是市场数据；上架素材里已有的《报价单》口径与此一致。

### 8.3 顺序：先卖服务，后发产品

报告的核心结论没有变——**第一优先是卖服务/接单，不是做产品**。理由：
- 仓库现 0 star / 0 fork，没有任何渠道流量。
- 「看门狗/健康检查」这类增值包获客≈0，前提是**已有用户**。
- 正确顺序：先接 3–5 单定制/代装服务（拿到真实站点需求 + 案例 + 口碑），再把重复出现的需求固化成适配包卖。

---

## 9. 合规边界（写死，不可越过）

✅ **允许**：本人单账号、已登录会话下的**个人生产力自动化**（抓自己的订单、笔记、榜单、行情）。

❌ **禁止**：
- 批量注册账号、多账号矩阵、绕过风控/验证码/设备指纹
- 采集他人隐私数据、破解付费内容（zlibrary 类站点绝不碰）
- 规避平台 ToS 的自动化
- 转售或共享账号态数据

> ⚠️ 特别提醒：`zlibrary`、`smzdm`、`xiaohongshu` 等适配器本身是上游提供的，**存在即存在**；我们的产品**不主动宣传、不提供教学、不承诺绕过**。上架文案里禁止出现「保证成功 / 100% / 最强 / 绕过风控 / 批量注册 / 多账号 / 代实名 / 一键薅羊毛」等表述（已自查，见《上架素材》01–04）。
>
> ⚠️ 与「薅羊毛」主线的边界：本次做的是**工具分发**，不做薅羊毛能力出海。变现靠**安装服务 + 适配器订阅 + 定制**，不靠代执行批量任务。

---

## 10. 风险与缓解

| 风险 | 等级 | 缓解 |
|---|---|---|
| 上游改架构导致便携包失效 | 中 | 锁定 node_modules 内 opencli 版本（`2.2.0`），不跟随 latest；打包脚本保留在仓库可复现 |
| 上游更新清空本地中文适配 | 中 | 用独立站点名（`zh-*`）不覆盖官方同名站；装包时做版本自愈 |
| Chrome 扩展需手动装，体验断点 | **高** | 向导必须做到「点一下 → 装完自动冒烟测试 → 出数据才算成功」 |
| 扩展 API 变更 | 中 | 上游扩展与 CLI 版本有兼容区间（`extensionCompatRange: >=1.7.0`），装包时校验 |
| 许可证误用（无 LICENSE 的周边仓库） | 中 | 只用 Apache-2.0 的 OpenCLI 包内适配器 + 自研；每条适配器标注来源与许可证 |
| junction 权限问题 | 中 | 见 7.1 三条对策 |
| 单文件 exe 期望落差 | 低 | 宣传口径改成「解压即用」，别喊「一个 exe」 |

---

## 11. 30 天执行计划

| 阶段 | 时间 | 动作 | 验收标准 |
|---|---|---|---|
| P0 | D1–D3 | 把便携包包装成安装器（NSIS/Inno）+ 中文向导（诊断 + 扩展安装引导 + 冒烟测试） | 一台干净 Win11 上 5 分钟装好并跑出数据 |
| P1 | D4–D12 | 写首批 10 个中文适配器（独立站名 `zh-*`） | 每个都有 `adapter test` 通过 + 真实数据截图 |
| P2 | D8–D20 | 微信/企微通知出口 | 一条命令 → 微信收到结果推送 |
| P3 | D10–D25 | **同时开始卖服务**：闲鱼/小红书上架「代装 + 定制」 | 3 单付费，收集真实需求 |
| P4 | D26–D30 | 按需求把重复项固化成适配包卖 | 适配包 v1 上架 |

---

## 12. 安装向导：已实现并实跑通过（2026-12-25）

可行性验证到「能卖的产品件」之间还差一个**一键安装向导**。本轮已把它做出来，并在 Chrome 关闭的冷启动状态下实跑通过。

### 12.1 交付物

`产品原型/OpenCLI-zh/setup/`

| 文件 | 作用 |
|---|---|
| `setup.mjs` | 主程序：安装 / 体检 / 卸载三种模式 |
| `一键安装.cmd` | 用户双击入口（切 UTF-8 代码页 65001，中文不乱码） |
| `setup.cmd` | ASCII 名入口（脚本调用用） |

```powershell
node setup/setup.mjs              # 安装向导
node setup/setup.mjs --diagnose   # 体检，输出可复制的报告（存到 ~/.opencli/diagnose.txt）
node setup/setup.mjs --uninstall  # 卸载（删安装目录 + 快捷方式，保留你自己的适配器）
node setup/setup.mjs --silent     # 全自动不提问
```

安装目录默认 `%LOCALAPPDATA%\OpenCLI-zh`，可用环境变量 `OPENCLI_INSTALL_DIR` 覆盖（便携 / 测试用）。

### 12.2 六步流程与实测结果

| 步骤 | 做什么 | 实测 |
|---|---|---|
| 1 | 检查环境 | ✅ 找到 Chrome、识别系统 Node、校验安装包完整 |
| 2 | 停旧服务 + 复制 | ✅ 复制前先停 daemon（否则 node.exe 被占用报 EBUSY）；装完 114.4MB |
| 3 | 配置适配器宿主 | ✅ 优先建目录链接；**建不了自动降级为真实目录副本**（见 7.1 的权限坑） |
| 4 | 启动 daemon + 连扩展 | ✅ **检测到 Chrome 没开会自动帮你打开**，扩展 259ms 连上；没装扩展则给商店链接 + 三步指引 |
| 5 | 冒烟测试 | ✅ 分两组跑：免插件组（头条 / V2EX）+ 需插件组（B站） |
| 6 | 快捷方式 | ✅ 桌面 + 开始菜单各一个 |

### 12.3 过程中修掉的 6 个真实 bug（都是实跑才暴露的）

| # | Bug | 现象 | 修法 |
|---|---|---|---|
| 1 | `setup/` 被整个包复制进去 | 安装目录 228.7MB（应为 114.4MB） | 只复制 `setup` 子目录 |
| 2 | daemon 占用 node.exe | 重装报 `EBUSY: resource busy or locked` | 复制前先 `daemon stop`，再加一次 EBUSY 重试 |
| 3 | `spawnSync` 启动 Chrome | 安装向导**永久挂起**（在等 Chrome 退出） | 改 `spawn` + `detached` + `unref` |
| 4 | 扩展检查时机不对 | daemon 没起就查扩展 → 误报「没装扩展」 | 先 `daemon restart`，再轮询等扩展握手（最多 30s） |
| 5 | 首条命令抢跑 | daemon 刚起、扩展还没握手 → 第一条命令失败 | 加 `waitForExtension()`；冒烟测试分组 |
| 6 | 提示语把两件事混了 | Chrome 没开 ≠ 扩展没装 | 分开检测，给两种不同指引 |

### 12.4 冷启动实测记录（Chrome 关闭状态下）

```text
[1/6] 检查运行环境              [OK] Chrome / Node / 安装包完整
[2/6] 复制到安装目录            [OK] 114.4 MB
[3/6] 配置适配器运行环境        [OK] 已建立目录链接
[4/6] 启动后台服务并连接扩展    [!] Chrome 没有在运行 → 已帮你打开 Chrome
                               [OK] 扩展已连接（版本 1.0.29，等待 259 ms）
[5/6] 冒烟测试                  [OK] 今日头条热榜（免插件）→ 抓到 1 条
                               [OK] V2EX 热榜（免插件）→ 抓到 1 条
                               [OK] B站实时榜（需插件）→ 抓到 1 条
                               [OK] 核心功能已验证可用：2/2 条免插件命令正常
[6/6] 创建桌面快捷方式          [OK] 桌面 + 开始菜单
```

**结论**：从「解压出来的文件夹」到「桌面双击就能用、而且当场自证可用」，这条路已经走通了。

---
## 附录 A：复现命令（本机实测）

```powershell
# 本地安装（不污染全局 npm）
$test = Join-Path $PSScriptRoot 'oc-test'
Set-Location $test
npm install --no-audit --no-fund --loglevel=error @jackwener/opencli
$BIN = Join-Path $test 'node_modules\.bin\opencli.cmd'

& $BIN --version                       # 2.2.0
& $BIN list                            # total: 1348
& $BIN list --site github
& $BIN doctor                          # 扩展连通性
& $BIN daemon status                   # pid / port 19825 / contextId
& $BIN browser open https://example.com --session research
& $BIN browser state --session research
& $BIN hackernews top --limit 3       # 有实时数据
& $BIN bilibili ranking --limit 3     # 有实时数据
& $BIN adapter init zhtest/ping        # 生成用户适配器脚手架
& $BIN list --site zhtest              # total: 1
& $BIN adapter status                  # builtinSites 178

# 便携包构建
node 产品原型/build.js <oc-test 目录> <输出目录> (Get-Command node).Source
```

**扩展安装**（Chrome 159 不能用 `--load-extension`）：

1. 打开 <https://chromewebstore.google.com/detail/opencli/ildkmabpimmkaediidaifkhjpohdnifk>
2. 点「添加至 Chrome」→ 原生气泡点「Add extension」
3. 页面显示：5.0 ★ / 16 评分 / **10 万用户** / 昨天更新

---

## 附录 B：数据来源

| 数据 | 来源 | 口径 |
|---|---|---|
| 33,763 ★ / Apache-2.0 | <https://api.github.com/repos/jackwener/OpenCLI> | 官方仓库，2026-12-24 实测 |
| Releases 只含扩展 zip | <https://api.github.com/repos/jackwener/OpenCLI/releases> | 官方 Releases API |
| 周边仓库 ★/许可证 | <https://api.github.com/users/jackwener/repos> | 官方仓库列表，2026-12-24 实测；「无 LICENSE」= 仓库无 LICENSE 文件 = 保留全部权利 |
| npm 包元数据 | <https://registry.npmjs.org/@jackwener/opencli> | 官方 registry |
| 扩展 10 万用户 / 5.0★ | Chrome Web Store 商品页 | 官方商店页面实测（截图留档） |
| 176 站点 / 71 中国站点 / 1348 命令 | 本机 `cli-manifest.json` + `opencli list` | 一手实测 |
| EPERM 对照实验 | 本机 6 组路径实验 | 一手实测，SHA-256 已核对二进制一致 |

---

## 附录 C：本目录文件清单

| 文件 | 说明 |
|---|---|
| `产品原型/build.js` | 便携包构建脚本（可复现 114.4MB 产物） |
| `产品原型/OpenCLI-zh/opencli-zh.cmd` | 主启动器（用包内便携 node.exe） |
| `产品原型/OpenCLI-zh/opencli-zh-sysnode.cmd` | 备用启动器（用系统 Node，安装到 Program Files 时用） |
| `产品原型/OpenCLI-zh/runtime/` | 包根：dist / clis / cli-manifest.json / node_modules |
| `产品原型/OpenCLI-zh/setup/` | 一键安装向导（安装 / 体检 / 卸载），已实跑通过 |
| `产品原型/工作流包/00-中文场景工作流设计.md` | 10 个中文场景工作流设计（含父线程验收记录） |

> 原型中的 `opencli-zh.cmd` 用的是包内 `node.exe`。若在受限路径下运行出现 junction EPERM（见 7.1），把该行改成指向 `C:\Program Files\nodejs\node.exe` 即可恢复——这正是安装器要自动处理的逻辑。
