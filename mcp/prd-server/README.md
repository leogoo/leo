# PRD 业务规则索引 MCP Server

> 从零构建一个 Claude Code MCP server 的实战拆解。以 `leo-prd` 为例，覆盖判据→设计→SDK→实现→注册→测试全流程。

---

## 1. 什么场景值得写 MCP

MCP（Model Context Protocol）是 LLM 调用外部工具的标准化协议。但**不是所有工具都该写成 MCP**——写之前先过判据：

| 判据 | 说明 |
|------|------|
| **私有的** | 数据/逻辑在自己的系统内，`grep` 搜不到，LLM 训练数据里没有。公开 API（如 yapi REST）直接用 curl 就行 |
| **写操作** | 不只是读，还需要写入/更新。curl 能读但"读后写回索引"需要服务端逻辑 |
| **服务端塑形** | 数据量大，需要服务端过滤/搜索后再给 LLM，不能每次都 dump 全量到上下文 |

**`leo-prd` 的自检**：
- ✅ 私有——PRD 文档和业务规则在企业内部，外部不可见
- ✅ 写操作——`prd_index` 支持增量追加规则到内存索引
- ✅ 服务端塑形——`prd_search_rules` 按关键词过滤、`prd_find_affected` 按文件匹配，不是 dump 全量 JSON
- **三中三，判据通过。**

---

## 2. 设计：先定工具接口，再写代码

MCP server 的本质是**暴露一组 tool**，每个 tool 有名称、参数 schema、返回值。设计顺序：

### 2.1 从调用方的需求倒推

PRD 评审 Agent 的工作流长这样：

```
1. 确认索引可用         → prd_health()
2. 按关键词搜相关规则     → prd_search_rules(keywords)
3. 按改动文件找受影响规则  → prd_find_affected(files)
4. 深入看某条规则+演化链  → prd_get_rule(ruleId)
5. 提取新规则追加到索引   → prd_index(newRules)
```

**工具不是越多越好**——5 个工具刚好覆盖"确认→搜索→定位→深读→写回"的完整闭环，缺一环就断链。

### 2.2 每个工具明确三要素

| 要素 | 示例 |
|------|------|
| **触发时机** | Agent 拿到改动文件列表后调 `prd_find_affected` |
| **输入 schema** | `files: string`（逗号分隔路径） |
| **输出结构** | `{ count, affected: [{ ruleId, module, ruleText, type, requiresRegression }] }` |

### 2.3 数据结构先于代码

`prd-index.json` 的字段设计是核心：

```jsonc
{
  "ruleId": "prd-202503-liq-5.1",       // 唯一标识，含模块+日期+版本
  "module": "清算",                       // 业务模块
  "keywords": ["保证金率", "margin"],      // 搜索用关键词
  "codePaths": ["src/formula/margin.ts"], // 关联代码路径（prd_find_affected 的核心）
  "ruleText": "保证金率低于 100% 时触发预警", // 人类可读的规则
  "type": "阈值判定",                      // 规则类型：阈值判定/空值守卫/公式一致性
  "verifiable": "marginRatio < 1.0 → 触发预警", // 机器可验证形式
  "confidence": "high",                   // 置信度：high/medium/low
  "previousVersion": "prd-202410-liq-3.2", // 演化链：上一版本
  "supersededBy": null,                   // 演化链：被哪个版本取代
  "source": "prd-202503-liq-v2.md",       // 来源文档
  "date": "2025-03-15"                    // 提取日期
}
```

**关键设计决策**：
- `previousVersion` / `supersededBy` 构成**双向链表**——可以从任意节点沿链走到头/尾，不需要中心化的版本号
- `codePaths` 是 `prd_find_affected` 的匹配依据——Agent 传入本次修改的文件，MCP 在服务端做匹配
- `confidence` 让 Agent 区分"必须验证"和"参考即可"

---

## 3. SDK 使用：MCP SDK v1.x 的核心 API

### 3.1 依赖

```json
{
  "dependencies": {
    "@modelcontextprotocol/sdk": "^1.0.0"
  }
}
```

SDK 自带了 `zod`——不需要额外安装，直接 `import { z } from 'zod'`。

### 3.2 Server 创建

```js
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

const server = new McpServer({
  name: 'leo-prd-mcp',
  version: '0.1.0'
});
```

### 3.3 Tool 注册（v1.29.0+ 必须用 Zod schema）

```js
import { z } from 'zod';

// ❌ 错误写法——SDK v1.29.0 拒绝普通对象
server.tool('my_tool', '描述',
  { keywords: { type: 'string' } },  // 会报错
  async ({ keywords }) => { ... }
);

// ✅ 正确写法——Zod schema
server.tool('prd_search_rules', '按关键词搜索 PRD 业务规则',
  { keywords: z.string().describe('搜索关键词，空格分隔') },
  async ({ keywords }) => {
    // 服务端逻辑
    return {
      content: [{ type: 'text', text: JSON.stringify(result, null, 2) }]
    };
  }
);
```

**踩坑记录**：MCP SDK v1.29.0 内部做了 Zod schema 校验，传普通对象会直接报 `"Tool expected a Zod schema or ToolAnnotations"`。这是最常见的入门坑。

### 3.4 Transport 与生命周期

```js
const transport = new StdioServerTransport();
await server.connect(transport);
console.error('[prd-mcp] 就绪');
```

- MCP server 通过 **stdio**（标准输入/输出）与 Claude Code 通信
- `console.log` 会污染 stdio 通道——**所有日志必须打到 `console.error`**
- Server 进程由 Claude Code 管理：启动插件时拉起，退出时 kill
- 数据在**内存**中——进程不死，索引不丢；进程重启，索引从 fixture 重新加载

### 3.5 返回值格式

```js
return {
  content: [{ type: 'text', text: JSON.stringify(data, null, 2) }]
};
```

`content` 是数组——可以返回多条消息。`type: 'text'` 是最常用的，SDK 也支持 `image`、`resource` 等类型。

---

## 4. 实现：逐个工具拆解

### 4.1 `prd_health` — 零参数的健康检查

```js
server.tool('prd_health', 'PRD 索引概要',
  {},  // 无参数 = 空对象
  async () => {
    const modules = [...new Set(index.rules.map(r => r.module))];
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          ruleCount: index.ruleCount,
          lastUpdated: index.lastUpdated,
          modules
        }, null, 2)
      }]
    };
  }
);
```

**设计要点**：这是 Agent 第一个调的工具。返回**概要**（总数、更新时间、模块列表），不返回规则内容——让 Agent 判断是否需要继续调搜索工具，而不是一次性灌全量数据。

### 4.2 `prd_search_rules` — 关键词搜索

```js
server.tool('prd_search_rules', '...',
  { keywords: z.string().describe('搜索关键词，空格分隔') },
  async ({ keywords }) => {
    const words = keywords.split(/\s+/).filter(Boolean);
    const matched = index.rules.filter(r => keywordMatch(r, words));
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({ count: matched.length, rules: matched })
      }]
    };
  }
);
```

**匹配逻辑**（`keywordMatch`）：
```js
function keywordMatch(rule, words) {
  const all = [...(rule.keywords || []), rule.module || ''].join(' ').toLowerCase();
  return words.some(w => all.includes(w.toLowerCase()));
}
```

**设计要点**：
- 匹配规则的所有 keywords + module 字段——不是精确匹配，是包含匹配
- OR 语义（`some`），不是 AND——宁多勿漏，Agent 可以自己再过滤
- 搜"保证金 margin"能命中 keywords 含 `["保证金率", "margin"]` 的规则

### 4.3 `prd_get_rule` — 单条详情 + 演化链

```js
server.tool('prd_get_rule', '...',
  { ruleId: z.string().describe('规则 ID') },
  async ({ ruleId }) => {
    const rule = index.rules.find(r => r.ruleId === ruleId);
    if (!rule) return {
      content: [{ type: 'text', text: JSON.stringify({ found: false, ruleId }) }]
    };
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          found: true,
          rule: { ...rule },
          historyChain: historyChain(rule)
        })
      }]
    };
  }
);
```

**演化链算法**（`historyChain`）：
```js
function historyChain(rule) {
  const chain = [{ ruleId: rule.ruleId, ruleText: rule.ruleText, date: rule.date }];
  // 向前追溯
  let cur = rule;
  while (cur.previousVersion) {
    const p = index.rules.find(r => r.ruleId === cur.previousVersion);
    if (!p) break;
    chain.unshift({ ruleId: p.ruleId, ruleText: p.ruleText, date: p.date });
    cur = p;
  }
  // 向后追踪
  cur = rule;
  while (cur.supersededBy) {
    const n = index.rules.find(r => r.ruleId === cur.supersededBy);
    if (!n) break;
    chain.push({ ruleId: n.ruleId, ruleText: n.ruleText, date: n.date });
    cur = n;
  }
  return chain;
}
```

**设计要点**：
- 不走中心化版本号，走**链表**——每条规则只记录前驱后继
- 即使索引里有 1000 条规则，单条演化链的查询只涉及 2~5 次 `find`
- Agent 看到演化链可以判断：当前代码应该遵循的是最新版本，旧版本只用于理解"为什么改"

### 4.4 `prd_find_affected` — 历史回归检测入口

```js
server.tool('prd_find_affected', '...',
  { files: z.string().describe('修改的文件路径，逗号分隔') },
  async ({ files }) => {
    const list = files.split(',').map(f => f.trim()).filter(Boolean);
    const affected = index.rules
      .filter(r => fileMatch(r, list))
      .map(r => ({
        ruleId: r.ruleId, module: r.module,
        ruleText: r.ruleText, type: r.type,
        requiresRegression: true
      }));
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({ count: affected.length, affected })
      }]
    };
  }
);
```

**匹配逻辑**（`fileMatch`）：
```js
function fileMatch(rule, files) {
  return files.some(f =>
    (rule.codePaths || []).some(p => f.includes(p) || p.includes(f))
  );
}
```

**设计要点**：
- 双向包含匹配——传入 `"src/formula/margin.ts"` 能命中 `codePaths: ["src/formula/margin.ts"]`
- 也支持反向——传入 `"margin"` 能命中 `codePaths: ["src/formula/margin.ts"]`
- 返回的每条规则都带 `requiresRegression: true`——这是给 Agent 的信号："这条历史规则需要在当前代码上重新验证"

### 4.5 `prd_index` — 增量索引（唯一写工具）

```js
server.tool('prd_index', '...',
  { newRules: z.string().describe('JSON 数组字符串') },
  async ({ newRules }) => {
    let added;
    try { added = JSON.parse(newRules); } catch {
      return { content: [{ type: 'text', text: '错误：newRules 不是合法 JSON' }] };
    }
    if (!Array.isArray(added)) return {
      content: [{ type: 'text', text: '错误：newRules 必须是数组' }]
    };
    const existing = new Set(index.rules.map(r => r.ruleId));
    const toAdd = added.filter(r => !existing.has(r.ruleId));
    index.rules.push(...toAdd);
    index.ruleCount = index.rules.length;
    index.lastUpdated = new Date().toISOString().split('T')[0];
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          added: toAdd.length,
          skipped: added.length - toAdd.length,
          totalRules: index.ruleCount
        })
      }]
    };
  }
);
```

**设计要点**：
- 输入是 `z.string()`（JSON 字符串），因为 Zod schema 不方便直接描述复杂嵌套对象——让 Agent 自己序列化更简单
- **增量 + 去重**：已有的 `ruleId` 直接跳过，不覆盖
- **只增不删**：旧规则通过 `supersededBy` 标记被替代，不在索引里删除——保留历史可追溯性
- 返回 `added/skipped/totalRules`——Agent 可以据此判断索引是否增长正常

---

## 5. 注册：让 Claude Code 发现它

### 5.1 Plugin 内注册

两个文件配合：

**`.mcp.json`**（root 级别，和 `plugin.json` 同目录）：
```json
{
  "mcpServers": {
    "leo-prd": {
      "command": "node",
      "args": ["${CLAUDE_PLUGIN_ROOT}/mcp/prd-server/index.mjs"]
    }
  }
}
```

**`plugin.json`**（声明 MCP 配置路径）：
```json
{
  "mcpServers": "./.mcp.json"
}
```

**关键点**：
- `${CLAUDE_PLUGIN_ROOT}` 是插件根目录的环境变量，Claude Code 在启动插件时自动注入——不需要硬编码绝对路径
- `command` + `args` 就是启动子进程的方式——和命令行完全一样
- Claude Code 在加载插件时读取 `.mcp.json`，启动子进程，建立 stdio 通信

### 5.2 直接挂到用户配置（也可以）

如果 MCP 不放在 plugin 里，也可以直接挂到 `~/.claude/.mcp.json` 或项目的 `.mcp.json`：

```json
{
  "mcpServers": {
    "leo-prd": {
      "command": "node",
      "args": ["/absolute/path/to/mcp/prd-server/index.mjs"]
    }
  }
}
```

放在 plugin 里还是独立挂，取决于 MCP 和 plugin 的耦合度——见 repo README §4 的判据讨论。

---

## 6. 测试：确保工具可调通

MCP server 通过 stdio 通信，测试脚本可以用 `stdio` transport 连上去调：

```js
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const client = new Client({ name: 'test', version: '1.0.0' });
const transport = new StdioClientTransport({
  command: 'node',
  args: ['./index.mjs']
});
await client.connect(transport);

// 列出工具
const tools = await client.listTools();
console.log('Tools:', tools.tools.map(t => t.name));

// 调用工具
const health = await client.callTool({
  name: 'prd_health',
  arguments: {}
});
console.log(JSON.parse(health.content[0].text));
```

**日常开发中最快的验证方式**：

```bash
# 启动 server，手动发 JSON-RPC 请求
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' | \
  node mcp/prd-server/index.mjs
```

但更简单的是直接写一个测试脚本——本项目的 `hooks/test-hooks.mjs` 模式可以复用。

---

## 7. 开发流程总结

```
1. 判据自检      私有？有写操作？需要服务端塑形？
   ↓
2. 设计工具接口   从调用方工作流倒推 tool 列表
   ↓
3. 设计数据结构   索引字段、演化链、匹配策略
   ↓
4. 写代码         McpServer + Zod schema + stdio transport
   ↓
5. 写 fixture     手写几条真实规则，覆盖各种类型
   ↓
6. 注册           .mcp.json + plugin.json
   ↓
7. 测试           用 Client 连上去逐一调 tool
   ↓
8. 对接调用方     在 review SKILL.md 的 Agent prompt 里写 MCP 工具调用指令
```

---

## 8. 常见坑

| 坑 | 表现 | 原因 | 解决 |
|----|------|------|------|
| **Zod schema 报错** | `"Tool expected a Zod schema or ToolAnnotations"` | SDK v1.29.0 强制 Zod | 用 `z.string().describe(...)` 替代 `{ type: 'string' }` |
| **console.log 污染** | Claude Code 解析 JSON-RPC 失败 | stdout 是通信通道 | 所有日志打 `console.error` |
| **进程杀后索引丢失** | 重启后规则数回到 fixture | 数据只在内存 | 方案 A：`prd_index` 后写回 JSON 文件；方案 B：接受内存模式（重启从 fixture 重建） |
| **大索引启动慢** | Server 启动等很久 | `readFileSync` 加载全量 | 流式解析或分文件存储 |
| **tool 数量过多** | Agent 选工具困难 | 设计时没做收敛 | 回头看调用方工作流，合并功能相近的工具 |

---

## 9. 和 plugin 其他组件的关系

```
plugin.json
  ├── hooks/          → 确定性语法层检查（exit 2 阻断）
  ├── skills/         → review skill 编排两层 Agent + 调 MCP 工具
  └── mcpServers/     → PRD 索引常驻内存，供 review skill 按需查询
       └── leo-prd    ← 本文件所在
```

- **MCP vs Hook**：MCP 做语义查询（"这个 PRD 规则代码兑现了吗"），Hook 做语法阻断（"金额字段不能用 number"）。各管一层。
- **MCP vs Skill**：MCP 是被调用的数据服务，Skill 是编排调用流程的指令。Skill 里写"调 `prd_search_rules`"，MCP server 执行查询返回结果。
