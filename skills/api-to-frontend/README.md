# api-to-frontend Skill

把后端接口文档转换为符合团队规范的前端对接代码（请求函数 + 类型 + mock），
输出到现有 service 模块目录下。面向交易系统前端。

## 解决什么问题

交易系统前端每天重复劳动：后端给接口文档 → 前端手写 TS 类型 → 写请求封装 → 造 mock。
这个过程**重复但无法用组件库封装**（每个接口字段都不同），且容易出错：
类型和文档对不上、金额字段误用 number 丢精度、字段名手抖、可空字段漏处理。

本 skill 把团队规范固化为 AI 可执行的流程，保证每次产出一致并可被脚本校验。

## 为什么是 Skill 而不是别的

这是个刻意的边界选择：

- **精度、颜色这类问题不该用 Skill 管** —— 它们应该用类型系统、封装好的工具函数、
  ESLint 解决。用 AI 打补丁掩盖基建缺失是反模式。
- **Skill 管的是"生成过程"** —— 从接口文档到代码的转换没有组件能封装，
  每次产出都不同，这才是 Skill 的用武之地。
- **Skill 指导 AI 调用已有封装，而非重新实现** —— 反复强调用团队的 `request` 实例、
  用 `formatPrice` 处理金额，skill 本身不碰这些实现。

## 产出物（每个接口 3 个文件，放现有模块下）

```
src/service/position/                  # 已存在的模块
├── position.types.ts                  # 模块共享类型（多接口共用时）
├── getPositionList.ts                 # 请求函数（复用团队 request）
├── getPositionList.types.ts           # 本接口独有的 Params/Resp
└── getPositionList.mock.ts            # mock 数据
```

**不生成 hook** —— 团队不为单接口建 hook，数据请求在业务组件中按需调用。

## 输入形态

- **内联文档**：Swagger / 表格 / 字段列表 / 口头描述
- **只有 yapi 链接**：需求文档里贴了一个或多个 yapi 接口链接（没有内联定义）时，
  先用 `scripts/yapi-fetch.mjs` 把链接批量拉成定义，再走正常流程：
  - 直接传链接或裸接口 id：`node scripts/yapi-fetch.mjs "<链接>" ...`
  - 从整篇文档抽链接：`cat 需求.md | node scripts/yapi-fetch.mjs --extract`
  - 需配 `YAPI_BASE_URL`/`YAPI_TOKEN`（多项目用 `YAPI_TOKENS` 映射）；未配置时回落到 `scripts/fixtures/`
  - 分类链接会列出接口供勾选；项目级链接 / 拉取失败会标红，请人工补内容，不臆测字段

## 单接口 vs 多接口

- **单接口**：直接生成三件套
- **多接口（一个需求内的多个接口文档）**：先把文档拆解成接口清单
  （语义名/method/path/归属模块/是否写操作/文档是否完整），**交用户确认后**再逐个生成。
  这一步把不确定性前置——避免漏接口、字段串味、模块归属出错，本质是 plan/apply 分离。
  共用类型会抽到模块共享文件，只被单接口使用的类型不抽（避免过度抽象）。

## 关键约束

| 约束 | 原因 |
|------|------|
| 金额/价格/数量字段一律 `string` | JS number 浮点运算丢精度，交易系统零容忍 |
| 必须复用团队 `request` 封装 | 拦截器/token/错误处理已统一，禁止自写 axios |
| 核心交易写操作只生成类型和 mock | 下单/撤单逻辑风险高，必须人工编写+评审 |
| 文档不清先问，不臆测 | 金融场景不能瞎猜 |
| 文件新增到现有模块，不新建目录 | 符合团队代码组织 |

## 目录结构

```
api-to-frontend/
├── SKILL.md                       # 主指令
├── references/
│   ├── conventions.md             # 命名/文件组织/类型规范
│   ├── request-setup.md           # 团队 request 封装用法
│   └── trading-field-types.md     # 交易领域字段类型映射
├── templates/
│   ├── api.template.ts            # 请求函数模板
│   ├── types.template.ts          # 类型模板
│   └── mock.template.ts           # mock 模板（含随机游走价格）
└── scripts/
    ├── validate-output.mjs        # 生成结果校验脚本
    ├── yapi-fetch.mjs             # 从 yapi 链接/id 批量拉取接口定义
    └── fixtures/                  # 离线回落样本（yapi 原始结构）
```

## 校验脚本能拦什么

`node scripts/validate-output.mjs <目录>` 自动检查：
- ❌ 金额字段用了 number 类型
- ❌ 自己 import axios / 用原生 fetch
- ⚠️ 未使用团队 request 封装
- ⚠️ 请求函数内有冗余 try/catch
- ⚠️ 出现单接口 hook（违反团队规范）
- ⚠️ 用了 TS enum（应用 const + as const）
- ⚠️ 接口三件套文件不全

确定性的事交给脚本兜底，灵活的事交给 AI —— 这是 skill 的设计哲学。

## 接入到你的项目

模板里的 `@/utils/request` 等路径是占位，接入时改成你们项目真实的封装路径。
`references/request-setup.md` 和 `trading-field-types.md` 按你们实际规范调整。

## 与自动化工具的关系

几百个规范接口更适合用 openapi-typescript 这类工具从 OpenAPI spec 批量生成。
本 skill 的优势在灵活——处理文档不规范、口头描述、需要领域类型映射的零散场景，
这些是批量工具搞不定的。两者互补。
