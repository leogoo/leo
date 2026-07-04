#!/usr/bin/env node
// S7b · PreToolUse(Bash)
// 提交门禁：拦截 git commit，先跑 validate-output（可选 tsc --noEmit），失败则阻止提交。
import { readHookInput } from './_lib.mjs';
import { existsSync } from 'node:fs';
import { execFileSync, execSync } from 'node:child_process';

const input = readHookInput();
const cmd = (input.tool_input || {}).command || '';

// 只拦真正的 git commit（排除 git commit --help 之类）
if (!/\bgit\s+commit\b/.test(cmd) || /--help|-h\b/.test(cmd)) process.exit(0);

const cwd = input.cwd || process.cwd();
const root = process.env.CLAUDE_PLUGIN_ROOT;
let failed = false;
let out = '';

// 1) 校验 src/service 下的生成产物
const serviceDir = `${cwd}/src/service`;
if (root && existsSync(serviceDir)) {
  const validator = `${root}/skills/api-to-frontend/scripts/validate-output.mjs`;
  if (existsSync(validator)) {
    try {
      out += execFileSync('node', [validator, serviceDir], { encoding: 'utf-8' });
    } catch (e) {
      failed = true;
      out += (e.stdout || '') + (e.stderr || '');
    }
  }
}

// 2) 可选 tsc --noEmit（默认关闭，避免大项目慢；LEO_PRECOMMIT_TSC=1 开启）
if (process.env.LEO_PRECOMMIT_TSC === '1' && existsSync(`${cwd}/tsconfig.json`)) {
  try {
    execSync('npx tsc --noEmit', { cwd, encoding: 'utf-8' });
  } catch (e) {
    failed = true;
    out += '\n[tsc --noEmit]\n' + (e.stdout || '') + (e.stderr || '');
  }
}

if (failed) {
  process.stderr.write('❌ 提交门禁未通过：\n' + out + '\n请修复后再提交。\n');
  process.exit(2);
}
process.exit(0);
