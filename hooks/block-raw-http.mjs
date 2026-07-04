#!/usr/bin/env node
// S6 · PreToolUse(Write|Edit|MultiEdit)
// 拦截 service 层裸用 axios / 原生 fetch / XMLHttpRequest，强制走团队封装的 request。
import { readHookInput, writtenContent, filePath, deny } from './_lib.mjs';

const input = readHookInput();
const fp = filePath(input);

// 只管前端代码文件
if (!/\.(ts|tsx|js|jsx)$/.test(fp)) process.exit(0);
// 只在 service 层强制（约束作用域，避免误杀其它地方的合理 fetch）
if (!/(^|\/)(service|services)\//.test(fp)) process.exit(0);
// 白名单：request 封装本体、测试文件
if (/utils\/request|(^|\/)request\.(ts|js)$|\.(test|spec)\./.test(fp)) process.exit(0);

const c = writtenContent(input);

if (/from\s+['"]axios['"]|require\(\s*['"]axios['"]\s*\)|import\s+axios\b/.test(c)) {
  deny(
    `禁止在 service 层直接使用 axios（${fp.split('/').pop()}）。\n` +
      `请改用团队封装的 request：import { request } from '@/utils/request'`,
  );
}
if (/new\s+XMLHttpRequest/.test(c) || /(^|[^.\w])fetch\s*\(/.test(c)) {
  deny(
    `禁止在 service 层直接使用原生 fetch / XMLHttpRequest（${fp.split('/').pop()}）。\n` +
      `请改用团队封装的 request：import { request } from '@/utils/request'`,
  );
}

process.exit(0);
