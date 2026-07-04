// hooks 回归测试（零依赖，node --test 运行）。
// 每个 hook 是独立进程：喂 stdin JSON，断言退出码（2=拦截，0=放行）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

const HOOKS = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(HOOKS); // plugin root

function run(script, input, env = {}) {
  const r = spawnSync('node', [join(HOOKS, script)], {
    input: JSON.stringify(input),
    encoding: 'utf-8',
    env: { ...process.env, ...env },
  });
  return r.status;
}
const write = (file_path, content) => ({ tool_name: 'Write', tool_input: { file_path, content } });

// ---------- block-trade-write ----------
test('写操作请求函数(closePosition.ts 含 request) → 拦截', () => {
  const code = `import { request } from '@/utils/request';\nexport function closePosition(p){ return request.post('/position/close', p); }`;
  assert.equal(run('block-trade-write.mjs', write('src/service/position/closePosition.ts', code)), 2);
});
test('写操作的 types 文件 → 放行', () => {
  assert.equal(run('block-trade-write.mjs', write('src/service/position/closePosition.types.ts', 'export interface X{}')), 0);
});
test('写操作的 mock 文件 → 放行', () => {
  assert.equal(run('block-trade-write.mjs', write('src/service/position/closePosition.mock.ts', 'export const m={}')), 0);
});
test('查询接口(getPositionList.ts 含 request) → 放行', () => {
  const code = `import { request } from '@/utils/request';\nexport function getPositionList(p){ return request.get('/position/list', p); }`;
  assert.equal(run('block-trade-write.mjs', write('src/service/position/getPositionList.ts', code)), 0);
});
test('写操作但只是占位(无请求实现) → 放行', () => {
  assert.equal(run('block-trade-write.mjs', write('src/service/order/cancelOrder.ts', '// TODO 人工实现')), 0);
});

// ---------- block-raw-http ----------
test('service 层 import axios → 拦截', () => {
  assert.equal(run('block-raw-http.mjs', write('src/service/order/foo.ts', `import axios from 'axios';`)), 2);
});
test('service 层裸用 fetch → 拦截', () => {
  assert.equal(run('block-raw-http.mjs', write('src/service/order/foo.ts', `export const f=()=>fetch('/x')`)), 2);
});
test('service 层走团队 request → 放行', () => {
  assert.equal(run('block-raw-http.mjs', write('src/service/order/foo.ts', `import { request } from '@/utils/request';`)), 0);
});
test('request 封装本体用 axios → 放行(白名单)', () => {
  assert.equal(run('block-raw-http.mjs', write('src/utils/request.ts', `import axios from 'axios';`)), 0);
});
test('非 service 文件用 fetch → 放行(作用域外)', () => {
  assert.equal(run('block-raw-http.mjs', write('src/components/Foo.tsx', `fetch('/x')`)), 0);
});

// ---------- precommit-gate + auto-validate（依赖 validate-output，用临时项目）----------
function makeProject(typesContent) {
  const proj = mkdtempSync(join(tmpdir(), 'leo-test-'));
  const dir = join(proj, 'src', 'service', 'position');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'getPositionList.types.ts'), typesContent);
  return { proj, dir };
}
const GOOD = `export interface PositionItem { symbol: string; pnl: string; }`;
const BAD = `export interface PositionItem { symbol: string; pnl: number; }`; // 金额 number 违规

test('precommit-gate: 非 git commit 命令 → 放行', () => {
  assert.equal(run('precommit-gate.mjs', { tool_input: { command: 'git status' } }), 0);
});
test('precommit-gate: git commit + 金额 number 违规 → 拦截', () => {
  const { proj } = makeProject(BAD);
  const status = run('precommit-gate.mjs',
    { cwd: proj, tool_input: { command: 'git commit -m x' } }, { CLAUDE_PLUGIN_ROOT: ROOT });
  rmSync(proj, { recursive: true, force: true });
  assert.equal(status, 2);
});
test('precommit-gate: git commit + 干净代码 → 放行', () => {
  const { proj } = makeProject(GOOD);
  const status = run('precommit-gate.mjs',
    { cwd: proj, tool_input: { command: 'git commit -m x' } }, { CLAUDE_PLUGIN_ROOT: ROOT });
  rmSync(proj, { recursive: true, force: true });
  assert.equal(status, 0);
});
test('auto-validate: 写入违规 types → 回灌(exit 2)', () => {
  const { proj, dir } = makeProject(BAD);
  const status = run('auto-validate.mjs',
    write(join(dir, 'getPositionList.types.ts'), BAD), { CLAUDE_PLUGIN_ROOT: ROOT });
  rmSync(proj, { recursive: true, force: true });
  assert.equal(status, 2);
});
test('auto-validate: 写入干净 types → 静默(exit 0)', () => {
  const { proj, dir } = makeProject(GOOD);
  const status = run('auto-validate.mjs',
    write(join(dir, 'getPositionList.types.ts'), GOOD), { CLAUDE_PLUGIN_ROOT: ROOT });
  rmSync(proj, { recursive: true, force: true });
  assert.equal(status, 0);
});
