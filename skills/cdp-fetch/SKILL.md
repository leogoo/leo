---
name: cdp-fetch
description: Use when WebFetch/curl to an internal/auth-required URL fail (401/redirect to login/empty body). Fetches the URL through the user's Chrome browser via CDP, reusing existing login cookies. Trigger: fetch an internal page, get auth token from browser, scrape a page that needs login, WebFetch returned 401 or login page.
---

# CDP Fetch — 用 Chrome 登录态拉取网页/API

## Overview

通过 Chrome DevTools Protocol (CDP) 连接用户正在运行的 Chrome，复用其全部 cookie/session 来拉取数据。

**原理**: Chrome 以 CDP 模式启动 → Playwright `connectOverCDP` → 所有 cookie 直接可用 → 请求任意 URL 自带登录态。

## 前置设置（一次性）

```bash
cd ~/.claude/skills/cdp-fetch && node fetch.js --setup
```

这会：关 Chrome → 增量同步 profile 到 `~/.claude/chrome-cdp-data/` → 以 CDP 模式重启 Chrome。

> 之后在新站点登录后，如需 CDP 也能用那些 cookie，重新执行 `--setup`（增量 rsync，很快）。

## 拉取数据

```bash
cd ~/.claude/skills/cdp-fetch && node fetch.js "<URL>" [--no-proxy]
```

| 参数 | 说明 |
|------|------|
| `<URL>` | 目标 URL（必填） |
| `--no-proxy` | 不使用代理（默认读取 `http_proxy` 环境变量） |
| `--setup` | 初始化/重新同步 Chrome CDP profile |

## 文件结构

```
~/.claude/skills/cdp-fetch/
├── SKILL.md          # 本文件
├── fetch.js          # 拉取脚本
├── package.json      # playwright 依赖
└── node_modules/

~/.claude/chrome-cdp-data/   # Chrome CDP profile（用户数据，非代码）
```
