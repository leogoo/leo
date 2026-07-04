#!/usr/bin/env node
// PRD 业务规则索引 MCP server — 常驻内存，按需查询，增量索引。
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(__dirname, 'fixtures', 'prd-index.json');

let index = { rules: [], lastUpdated: '', ruleCount: 0 };
try {
  const raw = JSON.parse(readFileSync(FIXTURE, 'utf-8'));
  index = { rules: raw.rules || [], lastUpdated: raw.lastUpdated || '', ruleCount: (raw.rules || []).length };
  console.error(`[prd-mcp] 已加载 ${index.ruleCount} 条规则，最后更新 ${index.lastUpdated}`);
} catch (e) { console.error(`[prd-mcp] 启动失败: ${e.message}`); process.exit(1); }

function keywordMatch(rule, words) {
  const all = [...(rule.keywords || []), rule.module || ''].join(' ').toLowerCase();
  return words.some((w) => all.includes(w.toLowerCase()));
}
function fileMatch(rule, files) {
  return files.some((f) => (rule.codePaths || []).some((p) => f.includes(p) || p.includes(f)));
}
function historyChain(rule) {
  const chain = [{ ruleId: rule.ruleId, ruleText: rule.ruleText, date: rule.date }];
  let cur = rule;
  while (cur.previousVersion) { const p = index.rules.find((r) => r.ruleId === cur.previousVersion); if (!p) break; chain.unshift({ ruleId: p.ruleId, ruleText: p.ruleText, date: p.date }); cur = p; }
  cur = rule;
  while (cur.supersededBy) { const n = index.rules.find((r) => r.ruleId === cur.supersededBy); if (!n) break; chain.push({ ruleId: n.ruleId, ruleText: n.ruleText, date: n.date }); cur = n; }
  return chain;
}

const server = new McpServer({ name: 'leo-prd-mcp', version: '0.1.0' });

server.tool('prd_health', 'PRD 索引概要：规则总数、最后更新时间、模块列表。', {}, async () => {
  const modules = [...new Set(index.rules.map((r) => r.module))];
  return { content: [{ type: 'text', text: JSON.stringify({ ruleCount: index.ruleCount, lastUpdated: index.lastUpdated, modules }, null, 2) }] };
});

server.tool('prd_search_rules', '按关键词搜索 PRD 业务规则。返回匹配的规则列表（规则ID、类型、可验证形式、置信度、代码路径）。',
  { keywords: z.string().describe('搜索关键词，空格分隔，如 "保证金 margin 强平"') },
  async ({ keywords }) => {
    const words = (keywords || '').split(/\s+/).filter(Boolean);
    const matched = words.length === 0 ? [] : index.rules.filter((r) => keywordMatch(r, words)).map((r) => ({ ruleId: r.ruleId, module: r.module, type: r.type, ruleText: r.ruleText, verifiable: r.verifiable, confidence: r.confidence, codePaths: r.codePaths, source: r.source }));
    return { content: [{ type: 'text', text: JSON.stringify({ count: matched.length, rules: matched }, null, 2) }] };
  },
);

server.tool('prd_get_rule', '获取单条 PRD 规则的完整信息 + 演化链（v1→v2→v3 修改记录）。',
  { ruleId: z.string().describe('规则 ID，如 prd-202503-liq-5.1') },
  async ({ ruleId }) => {
    const rule = index.rules.find((r) => r.ruleId === ruleId);
    if (!rule) return { content: [{ type: 'text', text: JSON.stringify({ found: false, ruleId }, null, 2) }] };
    return { content: [{ type: 'text', text: JSON.stringify({ found: true, rule: { ...rule }, historyChain: historyChain(rule) }, null, 2) }] };
  },
);

server.tool('prd_find_affected', '给定被修改的文件路径列表，找出可能受影响的历史 PRD 规则。历史回归检测核心入口。',
  { files: z.string().describe('修改的文件路径，逗号分隔，如 "src/formula/margin.ts,src/utils/liquidation.ts"') },
  async ({ files }) => {
    const list = (files || '').split(',').map((f) => f.trim()).filter(Boolean);
    const affected = index.rules.filter((r) => fileMatch(r, list)).map((r) => ({ ruleId: r.ruleId, module: r.module, ruleText: r.ruleText, type: r.type, requiresRegression: true }));
    return { content: [{ type: 'text', text: JSON.stringify({ count: affected.length, affected }, null, 2) }] };
  },
);

server.tool('prd_index', '将新 PRD 提取的规则增量追加到内存索引。输入为 JSON 数组字符串。已存在的 ruleId 去重跳过。索引只增不删——旧规则通过 previousVersion/supersededBy 标记演化。',
  { newRules: z.string().describe('JSON 数组，每项含 ruleId/module/keywords/codePaths/ruleText/type/verifiable/confidence/source/date，可选 previousVersion') },
  async ({ newRules }) => {
    let added; try { added = JSON.parse(newRules); } catch { return { content: [{ type: 'text', text: '错误：newRules 不是合法 JSON' }] }; }
    if (!Array.isArray(added)) return { content: [{ type: 'text', text: '错误：newRules 必须是数组' }] };
    const existing = new Set(index.rules.map((r) => r.ruleId));
    const toAdd = added.filter((r) => !existing.has(r.ruleId));
    index.rules.push(...toAdd);
    index.ruleCount = index.rules.length;
    index.lastUpdated = new Date().toISOString().split('T')[0];
    return { content: [{ type: 'text', text: JSON.stringify({ added: toAdd.length, skipped: added.length - toAdd.length, totalRules: index.ruleCount }, null, 2) }] };
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
console.error('[prd-mcp] 就绪');
