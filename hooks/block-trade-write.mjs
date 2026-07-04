#!/usr/bin/env node
// S5 · PreToolUse(Write|Edit|MultiEdit)
// 拦截「核心交易写操作」的请求函数自动生成。
// 团队规范：下单/撤单/平仓/划转等写操作只生成 类型 + mock，请求逻辑必须人工实现并评审。
import { readHookInput, writtenContent, filePath, deny } from './_lib.mjs';

// 核心写操作动词（接口语义名以此开头视为写操作）。按团队真实接口命名可增删。
const WRITE_VERBS = [
  'create', 'close', 'cancel', 'place', 'submit', 'transfer',
  'withdraw', 'deposit', 'modify', 'amend', 'liquidate', 'open',
];

const input = readHookInput();
const fp = filePath(input);
const base = fp.split('/').pop() || '';

// 只看「请求函数文件」：.ts 且非 types/mock/test/d.ts
const isApiFile = /\.ts$/.test(base) && !/\.(types|mock|test|spec|d)\.ts$/.test(base);
if (!isApiFile) process.exit(0);

const name = base.replace(/\.ts$/, '').toLowerCase();
const verb = WRITE_VERBS.find((v) => name.startsWith(v));
if (!verb) process.exit(0);

// 仅当内容里确实在「实现请求」时才拦（纯占位/注释不拦）
const content = writtenContent(input);
const implementsRequest =
  /\brequest\s*[.(<]/.test(content) ||
  /\baxios\b/.test(content) ||
  /\bfetch\s*\(/.test(content) ||
  /\.(post|put|delete|patch)\s*\(/i.test(content);
if (!implementsRequest) process.exit(0);

deny(
  `⚠️ 核心交易写操作（${base}）请求逻辑需人工实现并经额外评审。\n` +
    `本 skill 对下单/撤单/平仓/划转等写操作只生成类型和 mock，请求逻辑请人工编写。`,
);
