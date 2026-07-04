// hooks 共享工具：读取 hook 的 stdin JSON、抽取写入内容、统一拦截输出。
import { readFileSync } from 'node:fs';

export function readHookInput() {
  let raw = '';
  try {
    raw = readFileSync(0, 'utf-8'); // fd 0 = stdin
  } catch {
    /* no stdin */
  }
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return {};
  }
}

// 取本次 Write/Edit/MultiEdit 实际要写入的文本
export function writtenContent(input) {
  const ti = input.tool_input || {};
  if (typeof ti.content === 'string') return ti.content; // Write
  if (typeof ti.new_string === 'string') return ti.new_string; // Edit
  if (Array.isArray(ti.edits)) return ti.edits.map((e) => e.new_string || '').join('\n'); // MultiEdit
  return '';
}

export function filePath(input) {
  return (input.tool_input || {}).file_path || '';
}

// PreToolUse / PostToolUse 拦截：stderr + 退出码 2
export function deny(reason) {
  process.stderr.write(reason + '\n');
  process.exit(2);
}
