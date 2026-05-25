#!/usr/bin/env node
// 校验生成的代码是否符合团队规范
// 用法: node validate-output.mjs <生成文件所在目录>
// 退出码: 有 error 返回 1, 否则 0

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';

const dir = process.argv[2] || '.';
const errors = [];
const warnings = [];

// 金额/价格/数量字段名（用于检测是否误用 number 类型）
const MONEY_FIELDS =
  /(price|open|high|low|close|avgprice|volume|amount|qty|size|quantity|turnover|value|balance|margin|pnl)\??\s*:\s*number/i;

function walk(d) {
  let entries;
  try {
    entries = readdirSync(d, { withFileTypes: true });
  } catch {
    errors.push(`无法读取目录: ${d}`);
    return;
  }
  for (const f of entries) {
    const p = join(d, f.name);
    if (f.isDirectory()) walk(p);
    else if (f.name.endsWith('.ts')) checkFile(p);
  }
}

function checkFile(path) {
  const code = readFileSync(path, 'utf-8');
  const name = basename(path);
  const isTypes = name.endsWith('.types.ts');
  const isMock = name.endsWith('.mock.ts');
  const isApi = !isTypes && !isMock && name.endsWith('.ts');

  // 规则 1: 金额字段不能用 number 类型（仅查类型文件，按行查避免误伤）
  if (isTypes) {
    code.split('\n').forEach((line, i) => {
      if (MONEY_FIELDS.test(line)) {
        errors.push(
          `[${path}:${i + 1}] 金额/价格/数量字段用了 number，应改为 string: ${line.trim()}`,
        );
      }
    });
  }

  // 规则 2: 请求函数必须用团队 request，禁止 axios/fetch
  if (isApi) {
    if (/import\s+axios|from\s+['"]axios['"]/.test(code)) {
      errors.push(`[${path}] 禁止直接使用 axios，应使用团队封装的 request`);
    }
    if (/\bfetch\s*\(/.test(code)) {
      errors.push(`[${path}] 禁止直接使用原生 fetch，应使用团队封装的 request`);
    }
    if (!/from\s+['"]@\/utils\/request['"]/.test(code)) {
      warnings.push(`[${path}] 未检测到团队 request 引入（请确认 import 路径）`);
    }
    // 规则 3: 请求函数内不应有 try/catch（拦截器统一处理）
    if (/try\s*\{[\s\S]*?catch/.test(code)) {
      warnings.push(
        `[${path}] 请求函数内有 try/catch，确认是否必要（错误已由拦截器统一处理）`,
      );
    }
  }

  // 规则 4: 不允许出现单接口 hook（团队规范）
  if (/use(Query|Mutation|SWR)\s*\(/.test(code)) {
    warnings.push(
      `[${path}] 检测到 useQuery/useMutation/useSWR，团队不为单接口建 hook，确认是否应移除`,
    );
  }

  // 规则 5: 枚举不能用 TS enum
  if (/^\s*enum\s+\w+/m.test(code)) {
    warnings.push(`[${path}] 使用了 TS enum，团队规范用 const 对象 + as const`);
  }

  // 规则 6: 不应包 ApiResponse（request 已解包）
  if (isApi && /ApiResponse<|Resp<\s*{/.test(code)) {
    warnings.push(`[${path}] 疑似包了 ApiResponse 外层，request 已解包，泛型直接写 data 类型`);
  }
}

// 校验文件命名三件套是否齐全（同一接口名）
function checkTriplet(d) {
  let entries;
  try {
    entries = readdirSync(d);
  } catch {
    return;
  }
  // 模块共享类型文件（如 position.types.ts，文件名与所在目录同名）不算接口三件套
  const dirName = basename(d);
  const names = entries
    .filter((n) => n.endsWith('.ts'))
    .filter((n) => n !== `${dirName}.types.ts`);
  const bases = new Set(
    names.map((n) => n.replace(/\.(types|mock)\.ts$/, '').replace(/\.ts$/, '')),
  );
  for (const b of bases) {
    const hasApi = names.includes(`${b}.ts`);
    const hasTypes = names.includes(`${b}.types.ts`);
    const hasMock = names.includes(`${b}.mock.ts`);
    if (hasApi && (!hasTypes || !hasMock)) {
      warnings.push(
        `[${d}] 接口 ${b} 文件不全: ` +
          `${hasApi ? '✓api' : '✗api'} ${hasTypes ? '✓types' : '✗types'} ${hasMock ? '✓mock' : '✗mock'}`,
      );
    }
  }
}

walk(dir);
try {
  if (statSync(dir).isDirectory()) checkTriplet(dir);
} catch {}

console.log('\n=== 校验结果 ===');
if (errors.length === 0 && warnings.length === 0) {
  console.log('✅ 全部通过');
} else {
  errors.forEach((e) => console.log(`❌ ${e}`));
  warnings.forEach((w) => console.log(`⚠️  ${w}`));
}
console.log(`\n错误 ${errors.length} 个，警告 ${warnings.length} 个`);
process.exit(errors.length > 0 ? 1 : 0);
