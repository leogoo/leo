#!/usr/bin/env node
// S7a · PostToolUse(Write|Edit|MultiEdit)
// 生成/修改 service 层三件套文件后，自动跑 validate-output 校验，结果回灌给 Claude（非阻断式）。
import { readHookInput, filePath } from './_lib.mjs';
import { existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { execFileSync } from 'node:child_process';

const input = readHookInput();
const fp = filePath(input);

// 只对 service 层的生成产物触发
const isGenerated =
  /(^|\/)(service|services)\//.test(fp) && /\.ts$/.test(fp) && !/\.(test|spec|d)\.ts$/.test(fp);
if (!isGenerated) process.exit(0);

const root = process.env.CLAUDE_PLUGIN_ROOT;
if (!root) process.exit(0); // 未在 plugin 环境中，跳过

const dir = dirname(fp);
if (!existsSync(dir)) process.exit(0);

const validator = `${root}/skills/api-to-frontend/scripts/validate-output.mjs`;
if (!existsSync(validator)) process.exit(0);

try {
  execFileSync('node', [validator, dir], { encoding: 'utf-8' });
  process.exit(0); // 通过：静默
} catch (e) {
  process.stderr.write(
    (e.stdout || '') + (e.stderr || '') + '\n上述为生成结果校验,请修复后继续。\n',
  );
  process.exit(2); // 把问题回灌给 Claude
}
