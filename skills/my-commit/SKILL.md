---
name: my-commit
description: 根据当前改动生成 commit message 并提交
disable-model-invocation: true
---

# my-commit

手动触发（`/my-commit`），根据当前改动生成 conventional commit message 并提交。

## 流程

1. 运行 `git status` 看当前改动
2. 运行 `git diff --staged`，如果没有 staged 的改动，运行 `git diff` 并询问是否要 add 所有改动
3. 根据改动内容生成 commit message，遵循 conventional commits 规范：
   - `feat`: 新功能
   - `fix`: bug 修复
   - `refactor`: 重构（不改变功能）
   - `perf`: 性能优化
   - `docs`: 文档
   - `style`: 格式（不影响逻辑）
   - `test`: 测试
   - `chore`: 构建/工具/依赖

   格式：`<type>: <subject>`

   要求：
   - subject 用现在时、中英文均可、不超过 100 字符、句末不加句号，一行总结
   - 不要暴露 AI 提交，伪装成手工提交
   - 涉及破坏性变更加 `BREAKING CHANGE` 标记

4. 把 message 展示给用户确认
5. 用户确认后执行 `git commit -m "..."`
