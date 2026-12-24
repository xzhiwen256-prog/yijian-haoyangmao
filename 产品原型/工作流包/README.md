# 中文场景工作流包

基于 [OpenCLI](https://github.com/jackwener/OpenCLI)（Apache-2.0）的中文场景编排器。
把多个站点的数据一次抓下来，合成一张人能直接看的表。

当前已实现 **场景 1：每日全网热榜选题早报**。

---

## 快速开始

**双击** `runner/生成早报.cmd` 即可（会自动找 node、找 runtime、跑完停住等你看完）。

命令行：

```powershell
node runner/run-hotboard.mjs                 # 默认 8 个源，每个源 10 条
node runner/run-hotboard.mjs --limit 5       # 每个源取 5 条
node runner/run-hotboard.mjs --tier free     # 只跑免插件的源（不装 Chrome 扩展也能用）
node runner/run-hotboard.mjs --only toutiao,v2ex
node runner/run-hotboard.mjs --out D:\早报    # 指定输出目录
node runner/run-hotboard.mjs --json          # 只把 JSON 打到 stdout，不写文件（给脚本用）
node runner/run-hotboard.mjs --list          # 列出所有源
```

### 依赖

| 依赖 | 说明 |
|---|---|
| OpenCLI 中文增强版 | 没装先跑「一键安装.cmd」（装到 `%LOCALAPPDATA%\OpenCLI-zh`） |
| Node.js ≥ 20.18.1 | 找不到时 `生成早报.cmd` 会依次尝试：`OPENCLI_NODE` → 仓库内便携包 → `%LOCALAPPDATA%\OpenCLI-zh\node.exe` → PATH 里的 `node` |
| Chrome 扩展（可选） | **只是增强件**。8 个源里 5 个不需要它；没装时需扩展的源会被标「未解锁」并跳过，其余照跑 |

---

## 输出

每次运行在 `输出/` 下生成三个文件（文件名带日期）：

| 文件 | 给谁看 | 说明 |
|---|---|---|
| `热榜早报-YYYY-MM-DD.md` | 人 | 一览表 + 分平台明细，带原文链接 |
| `热榜早报-YYYY-MM-DD.csv` | Excel | 带 UTF-8 BOM，双击打开中文不乱码 |
| `热榜早报-YYYY-MM-DD.jsonl` | 程序 | 一行一条，失败的源也写进去（`status=failed`），方便排错与二次加工 |

`示例输出/` 里放着一份真实跑出来的样例。

---

## 目录结构

```
工作流包/
├── README.md
├── 00-中文场景工作流设计.md      # 10 个场景的设计 + 实跑验收记录
├── workflows/
│   └── 01-hotboard-daily.json    # 工作流配置：源清单、命令、字段映射
├── runner/
│   ├── run-hotboard.mjs          # 编排器主程序
│   ├── 生成早报.cmd               # 双击入口
│   ├── lib/
│   │   ├── opencli.mjs           # 定位并调用 OpenCLI、解析输出、探测扩展
│   │   ├── errors.mjs            # 退出码/错误码 → 人话分类
│   │   ├── normalize.mjs         # 各站字段名 → 统一行结构
│   │   └── export.mjs            # Markdown / CSV / JSONL 导出
│   └── tools/
│       └── manifest-info.mjs     # 查上游 manifest：命令/参数/返回字段
└── 输出/                          # 运行时生成（已 gitignore）
```

---

## 加一个新源

改 `workflows/01-hotboard-daily.json` 一个条目就行：

```json
{
  "id": "toutiao",
  "platform": "今日头条",
  "tier": "free",
  "argv": ["toutiao", "hot", "--limit", "@limit", "-f", "json"],
  "fields": { "title": "title", "metric": "hot_value", "metricName": "热度", "url": "url", "extra": "label" }
}
```

| 字段 | 说明 |
|---|---|
| `id` | 源的内部标识，`--only` 用它 |
| `platform` | 展示名 |
| `tier` | `free` = 免扩展；`ext` = 需要 Chrome 扩展 |
| `argv` | 命令模板，`@limit` 会被替换成实际条数 |
| `fields` | 各站字段名 → 统一字段的映射 |

### 三条硬规则

1. **只写选项参数，不要位置参数。** 上游 manifest 里标 `positional` 的参数必须按位置传，写成 `--xxx` 会报 `commander.unknownOption`（退出码 2）。
2. **参数名不能靠猜。** 先查 `runner/tools/manifest-info.mjs` 或跑 `opencli <site> <cmd> --help`。
3. **不做跨平台数值换算。** 各站「热度」口径不同（头条是指数、微博是热搜值、V2EX 是回复数），换算等于造假。只保留原字段名和原值。

---

## 已知限制（实测确认）

| 源 | 现象 |
|---|---|
| 知乎 | `zhihu hot` 返回成功但数据为空，需要先 `opencli zhihu login` |
| 一亩三分地 | 站点自身返回 HTTP 403，反爬，未纳入本场景 |
| 扩展未连接 | 需扩展的源整体跳过并标记「未解锁」，不影响免插件的源 |

---

## 合规边界

本工作流包只做一件事：**在本人已登录的浏览器会话下，抓取公开热榜/资讯列表**。

不涉及：批量注册、多账号矩阵、绕验证码或风控、破解付费内容、抓取他人隐私、转卖数据。
每个源只发一条常规浏览请求，并发上限 3，不做高频压测。

---

## 许可

编排器代码为本仓库自有；依赖的上游 OpenCLI 为 Apache-2.0（允许闭源包装）。
`workflows/*.json` 里的字段映射基于上游 `cli-manifest.json` 实测整理。