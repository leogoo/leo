# leo plugin — MVP 实施计划:把"对接"段武装到牙

> 目标:交易前端对接全流程 copilot(面试作品集导向)。
> 本计划覆盖 MVP = **已有 skill + yapi 取数脚本 + hooks + 标准 plugin 结构**。
> 全状态脚手架在 MVP 之后,不在本计划内。
> 评审由 CLAUDE.md 规则驱动（Agent tool + 全新上下文），不设专用 subagent，详见 README 面试辅导 §5。

## 进度（2026-06-27）

- ✅ **S0** plugin 结构重构（plugin.json / marketplace.json / hooks 目录）
- ✅ **S1** yapi 取数脚本 `yapi-fetch.mjs`（支持链接/裸 id/--extract，fixture 回落）
- ✅ **S2** api-to-frontend 接 yapi 脚本（SKILL.md「前置步骤」分支）
- ⏸️ **S3 / S4** MCP —— 暂缓，方向待定
- ✅ **S5** hook 写操作拦截 `block-trade-write.mjs`
- ✅ **S6** hook axios/fetch 裸用拦截 `block-raw-http.mjs`
- ✅ **S7** hook 校验 + 提交门禁 `auto-validate.mjs` / `precommit-gate.mjs`
- ✅ **S8** README（含完整面试辅导）
- ❌ ~~agents/~~ —— 评估后删除：固定清单收窄审查范围，CLAUDE.md 规则 + Agent tool 更全面
- 验证：`node --test hooks/test-hooks.mjs` 15/15 通过；三个 manifest JSON 合法

## 能力归位(本次决策结果)

- **yapi → 不用 MCP,用链接/脚本**:yapi open API 一个 GET 带 token 就返回 JSON,MCP 对"取数据"没增量,纯包 curl 在面试里反而是减分项。
- **MCP → 行情数据**:实时/限流/鉴权/多 symbol 让 MCP 真正比链接有价值,且公开 API 现场可 live demo。
- **行情 MCP 挂在 api-to-frontend 第 5 步(mock 生成)**:用真实合约规格(tick size、价格小数位、面值)让 mock 从"瞎编"变"符合真实精度"。

## 一句话演示目标(MVP 验收的"北极星")

> 给一个 yapi 接口 id → 脚本拉出接口定义 → 行情 MCP 拉该 symbol 的真实规格
> → api-to-frontend 生成 types/api/mock(mock 数值符合真实 tick size/精度)
> → 过程中 hook 现场拦下一个违规(写 closePosition 请求逻辑 / import axios)→ 自动跑校验通过。
>
> 这一条 demo 同时秀出 **skill + 脚本 + MCP + hooks** 四种能力。

---

## 切片总览与依赖

```
S0 结构重构 (地基)
   ├── S1 yapi 取数脚本 ──────→ S2 skill 接 yapi 脚本(给 id 直接拉)
   ├── S3 行情数据 MCP ───────→ S4 skill mock 接行情 MCP(真实精度)
   └── S5 hook 写操作拦截  ┐
       S6 hook axios拦截   ├─ 三条互不依赖,只依赖 S0,工作量不小 →【可并行】
       S7 hook 校验+门禁   ┘
S8 端到端 demo + README (依赖全部)
```

依赖顺序:`S0` → `(S1→S2)` 与 `(S3→S4)` 与 `(S5 ∥ S6 ∥ S7)` 可同时推进 → `S8`。
S5/S6/S7 互不依赖，可并行推进。

---

## S0 · Plugin 结构重构(地基)

**做什么**
- 新建 `.claude-plugin/plugin.json`(name=`leo`,version,description,author)。
- 目录归位到 plugin root:`skills/`(已有)、新建 `hooks/`、`scripts/`、`mcp/`、根 `.mcp.json`。
- 重写 `.claude-plugin/marketplace.json`:把 `leo` 整体作为**一个 plugin**(source `.`),不再把单个 skill 当 plugin 暴露。
- 路径一律用 `${CLAUDE_PLUGIN_ROOT}`,禁绝对路径。

**验收判据(机器可读)**
- `/plugin` 列表出现 `leo`,可 enable;`api-to-frontend` skill 仍能被触发。
- `node scripts/validate-output.mjs` 在新结构下仍可调用,退出码 0。
- `cat .claude-plugin/plugin.json | jq .` 解析成功。

---

## S1 · yapi 取数脚本(依赖 S0)

**做什么**
- `scripts/yapi-fetch.mjs`:入参接口 id(或 catId 列清单),用 `YAPI_BASE_URL`+`YAPI_TOKEN` 调 yapi open API,输出**塑形后的精简结构**(method/path/req/res 字段、可空性、枚举),不是原始大 JSON。
- 凭据走环境变量,不进对话上下文。
- 无 token 时回落到 `scripts/fixtures/` 脱敏样本:`getPositionList`(查询完整)、`closePosition`(写操作)、`getOrderHistory`(缺 status 枚举,演示文档不全)。

**验收判据**
- `node scripts/yapi-fetch.mjs --id getPositionList` 输出精简结构,退出码 0。
- 无 token 时自动用 fixture,退出码 0;有 token 时打真实 yapi。
- 单测:fixture 加载 + 响应塑形(Vitest 红-绿)。

---

## S2 · api-to-frontend 接 yapi 脚本(依赖 S1)

**做什么**
- 改 `skills/api-to-frontend/SKILL.md`:输入为 yapi 接口 id/链接时,先跑 `yapi-fetch.mjs` 拿定义,再走原第 0~5 步;输入为文档时走老路径。
- "何时使用" 补一句:支持"对接接口 #1234"只给 id 的用法。

**验收判据**
- 输入"对接 getPositionList"→ 自动跑脚本 → 生成三件套 → `validate-output.mjs` 退出码 0。
- `closePosition` 的 id → 只生成 types+mock,请求逻辑标注人工(与 S5 双保险)。

---

## S3 · 行情数据 MCP server(依赖 S0)

**做什么**
- TS + `@modelcontextprotocol/sdk`,放 `mcp/market-server/`,接公开行情(如 Binance,无需鉴权可直连)。
- 暴露工具:
  - `get_symbol_spec(symbol)` → tick size、价格小数位、数量步进、合约面值。
  - `get_recent_klines(symbol, interval, limit)` → 近期 K 线(给 mock 取真实价格区间/波动)。
- 注册根 `.mcp.json`,command=node,args=`${CLAUDE_PLUGIN_ROOT}/mcp/market-server/dist/index.js`。
- 处理限流/超时:失败回落到内置合理默认规格,不阻断生成。

**验收判据**
- `get_symbol_spec("BTCUSDT")` 返回真实 tick size 等,退出码 0;断网时回落默认值。
- Claude Code 重启后工具可见可调。
- 单测:响应解析 + 回落逻辑。

---

## S4 · api-to-frontend mock 接行情 MCP(依赖 S3)

**做什么**
- 改 SKILL 第 5 步 + `templates/mock.template.ts`:生成 mock 前调 `get_symbol_spec`/`get_recent_klines`,用真实规格生成——
  价格按真实 tick size 对齐、随机游走在真实区间内、K 线 high/low 关系正确、pnl 与方向一致。
- 无行情数据时回落到现有随机逻辑,不阻断。

**验收判据**
- 生成的 mock 价格符合该 symbol 真实 tick size(小数位/步进可断言),退出码 0。
- 断开 MCP 时仍能生成(回落),validate 退出码 0。

---

## S5 · Hook ① 核心写操作自动生成拦截【可并行,依赖 S0】

**做什么**
- `hooks/hooks.json` 注册 `PreToolUse` matcher `Write|Edit`,command 调 `scripts/block-trade-write.mjs`。
- 逻辑:目标是请求函数文件(`.ts` 且非 `.types.ts`/`.mock.ts`)且文件名/路径命中核心写操作关键词且含真实请求调用 → `exit 2` 拦截,stderr 输出 `⚠️ 核心交易写操作,请求逻辑需人工实现并经额外评审`。

**验收判据**
- 写 `closePosition.ts`(含 request 调用)→ 退出码 2,stderr 含警示语。
- 写 `closePosition.types.ts`/`.mock.ts`/`getPositionList.ts`(查询)→ 退出码 0。
- 关键词命中单测(正例+反例)。

---

## S6 · Hook ② axios/fetch 裸用拦截【可并行,依赖 S0】

**做什么**
- `PreToolUse` matcher `Write|Edit`,command 调 `scripts/block-raw-http.mjs`。
- 命中:content 含 `from 'axios'`/`require('axios')`/`new XMLHttpRequest`/顶层 `fetch(` 且落在 service 目录 → `exit 2`,提示走团队 request。白名单:request 封装文件本身、测试文件。

**验收判据**
- 写含 `import axios` 的 service 文件 → 退出码 2,提示用 request;正常 import request → 退出码 0。
- 单测覆盖正反例 + 白名单。

---

## S7 · Hook ③ 生成后自动校验 + 提交门禁【可并行,依赖 S0】

**做什么**
- `PostToolUse` matcher `Write|Edit`:写入命中 skill 产出文件则自动跑 `validate-output.mjs <模块目录>`,失败回灌提示(非阻断)。
- 提交门禁:`PreToolUse` matcher `Bash`,command 调 `scripts/precommit-gate.mjs` 拦 `git commit`,跑 `validate-output` + `tsc --noEmit`,失败 `exit 2`。
- (console error / network 字段符合 yapi 的检查依赖验证段,留到 MVP 之后,代码留 TODO。)

**验收判据**
- 生成文件后 PostToolUse 自动跑 validate 并贴输出。
- 故意把 amount 写成 number → `git commit` 被拦,退出码 2;修正后放行。

---

## S8 · 端到端 demo + README(依赖全部)

**做什么**
- `README.md`:plugin 定位、架构图(skill/yapi 脚本/hooks)、安装步骤、一条龙 demo 走查、面试辅导。
- demo:用 yapi fixture 走完北极星链路,可复现、可录屏。

**验收判据**
- 干净环境按 README 跑通整条 demo,无手工兜底。
- README 含面试辅导:① 为何 hook 而非 prompt ② 为何不做专用评审 agent ③ MCP 判据与逐个否决记录。

---

## 动工前需你拍板的 3 个开放点

1. **MCP/脚本语言**:推荐 TypeScript(与前端栈一致,面试好讲)。同意?
2. **团队 request 的真实 import 路径**:S6 白名单 + skill 模板要用(如 `@/utils/request`)。给我实际路径。
3. **核心写操作关键词表**:默认 `close/cancel/place/order/transfer/withdraw/deposit`,按你们真实接口命名要不要补?

> 方案确认后再进入实现(TDD:S1/S3/S4/S5/S6 的纯逻辑先红-绿-重构)。未确认不写实现代码。
