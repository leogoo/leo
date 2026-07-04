# hooks 系统说明

Hooks 是 Claude Code 的扩展点，在 agent 调用工具（Write、Edit、Bash 等）时自动触发。`hooks.json` 定义匹配规则和执行逻辑。

## PreToolUse vs PostToolUse

| 钩子类型 | 触发时机 | 能否阻止工具执行 |
|---|---|---|
| PreToolUse | 工具执行**前** | 能，exit 2 阻止 |
| PostToolUse | 工具执行**后** | 否，仅校验/提示 |

执行流程：

```
Agent 调用工具
    │
    ▼
PreToolUse ──→ 读 stdin（获取本次调用参数和内容）──→ exit 2 阻止 / exit 0 放行
    │
    ▼
工具实际执行（Write / Edit / Bash / ...）
    │
    ▼
PostToolUse ──→ 事后校验（只读，不能回挡）
```

## PreToolUse 怎么在写入前拦截

**PreToolUse 读取的是 agent 的"意图"，不是磁盘上的文件。** Claude Code 在触发钩子时，通过 stdin 把本次工具调用的完整参数以 JSON 格式传入：

```json
{
  "tool_name": "Write",
  "tool_input": {
    "file_path": "src/service/api.ts",
    "content": "import axios from 'axios';\n..."
  }
}
```

钩子脚本通过 `readHookInput()`（`_lib.mjs`）读取 stdin，用 `writtenContent()` 提取即将写入的文本，正则匹配违规内容后 `deny()` 阻止。此时磁盘尚未被修改。

## 当前钩子一览

| 钩子 | 匹配 | 职责 |
|---|---|---|
| `block-raw-http` | PreToolUse(Write\|Edit) | 拦截 service 层裸用 axios / fetch / XMLHttpRequest，强制走封装的 request |
| `precommit-gate` | PreToolUse(Bash) | 拦截 agent 的 `git commit`，提交前校验 service 产物（+ 可选 tsc） |
| `auto-validate` | PostToolUse(Write\|Edit) | 写入后自动校验生成产物，失败仅提示不阻止 |

## 退出码约定

| 退出码 | 含义 |
|---|---|
| 0 | 通过，放行 |
| 2 | 拦截，阻止工具执行 |

## 注意事项

- Hooks **只在 agent 调用工具时生效**，不影响你在终端手动执行命令。
- PreToolUse(Bash) 匹配所有 Bash 命令，钩子脚本内通过正则快速过滤无关命令（如 `precommit-gate` 只处理 `git commit`）。
- `_lib.mjs` 提供共享工具：`readHookInput()` 读 stdin、`writtenContent()` 提取写入内容、`filePath()` 取文件路径、`deny()` 统一拦截输出。
