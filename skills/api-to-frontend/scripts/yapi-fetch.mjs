#!/usr/bin/env node
// 从 yapi 链接(或接口 id)拉取接口定义，供 api-to-frontend skill 使用。
// 解决场景：一个需求文档里贴了多个 yapi 链接，需要逐个拉取定义再生成代码。
//
// 用法:
//   node yapi-fetch.mjs <url-or-id> [<url-or-id> ...]
//   cat 需求文档.md | node yapi-fetch.mjs --extract     # 从文档文本里自动抽链接
//
// 环境变量:
//   YAPI_BASE_URL   yapi 域名, 如 http://yapi.company.com（传完整 URL 时可省略）
//   YAPI_TOKEN      默认 project token
//   YAPI_TOKENS     可选, JSON 字符串 {"<projectId>":"<token>"} 多项目 token 映射
//
// 无 token / 拉取失败时回落到 ./fixtures/<id>.json（yapi 原始结构），保证离线可演示。
//
// 输出: JSON 数组到 stdout，每项为:
//   接口:   { source, type:'interface', ok:true, source_from:'api'|'fixture', interface:{...} }
//   分类:   { source, type:'cat', ok:true, list:[{id,title,method,path}] }  ← 需用户勾选
//   项目:   { source, type:'project', ok:false, error:'范围过大，请改用具体接口或分类链接' }
//   失败:   { source, type, ok:false, error }                                ← 标红待人工

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURE_DIR = join(__dirname, 'fixtures');

const BASE = (process.env.YAPI_BASE_URL || '').replace(/\/$/, '');
const DEFAULT_TOKEN = process.env.YAPI_TOKEN || '';
let TOKEN_MAP = {};
try {
  TOKEN_MAP = process.env.YAPI_TOKENS ? JSON.parse(process.env.YAPI_TOKENS) : {};
} catch {
  console.error('⚠️  YAPI_TOKENS 不是合法 JSON，已忽略');
}

const tokenFor = (pid) => TOKEN_MAP[pid] || DEFAULT_TOKEN;
const tryParse = (s) => {
  if (!s || typeof s !== 'string') return s ?? null;
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
};

// 把一个 yapi 链接/裸 id 解析成 { type, pid, id, base }
function classify(raw) {
  const s = raw.trim();
  if (/^\d+$/.test(s)) return { type: 'interface', pid: '', id: s, base: BASE };

  let u;
  try {
    u = new URL(s);
  } catch {
    return { type: 'unknown', raw: s };
  }
  const base = `${u.protocol}//${u.host}`;
  const path = u.pathname;
  const pid = (path.match(/\/project\/(\d+)/) || [])[1] || '';

  let m;
  if ((m = path.match(/\/interface\/api\/cat_(\d+)/)))
    return { type: 'cat', pid, id: m[1], base };
  if ((m = path.match(/\/interface\/api\/(\d+)/)))
    return { type: 'interface', pid, id: m[1], base };
  if (pid) return { type: 'project', pid, base };
  return { type: 'unknown', raw: s };
}

// yapi 原始接口结构 → 精简结构（不做类型转换，交给 skill 的第 1/3 步）
function shapeInterface(d) {
  return {
    id: d._id,
    title: d.title,
    method: d.method,
    path: d.path,
    req_params: d.req_params || [], // 路径参数
    req_query: d.req_query || [], // query 参数
    req_body: tryParse(d.req_body_other), // body JSON schema
    req_body_form: d.req_body_form || [], // form 参数
    res_body: tryParse(d.res_body), // 响应 JSON schema
  };
}

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  if (json.errcode && json.errcode !== 0) throw new Error(json.errmsg || `errcode ${json.errcode}`);
  return json.data;
}

function fromFixture(id) {
  const p = join(FIXTURE_DIR, `${id}.json`);
  if (!existsSync(p)) return null;
  return JSON.parse(readFileSync(p, 'utf-8'));
}

async function fetchInterface(t) {
  const base = t.base || BASE;
  const token = tokenFor(t.pid);
  // 优先打真实 yapi
  if (base && token) {
    try {
      const data = await getJson(`${base}/api/interface/get?id=${t.id}&token=${token}`);
      return { ok: true, source_from: 'api', interface: shapeInterface(data) };
    } catch (e) {
      // 落到 fixture
      const fx = fromFixture(t.id);
      if (fx) return { ok: true, source_from: 'fixture', interface: shapeInterface(fx) };
      return { ok: false, error: `拉取失败(${e.message})，且无 fixture。请补 token 或粘贴该接口内容` };
    }
  }
  // 无 base/token → fixture
  const fx = fromFixture(t.id);
  if (fx) return { ok: true, source_from: 'fixture', interface: shapeInterface(fx) };
  return {
    ok: false,
    error: '未配置 YAPI_BASE_URL/YAPI_TOKEN 且无 fixture。请配置后重试，或直接粘贴该接口内容',
  };
}

async function fetchCat(t) {
  const base = t.base || BASE;
  const token = tokenFor(t.pid);
  if (!base || !token)
    return { ok: false, error: '分类链接需要 YAPI_BASE_URL/YAPI_TOKEN 才能展开' };
  try {
    const data = await getJson(
      `${base}/api/interface/list_cat?catid=${t.id}&page=1&limit=200&token=${token}`,
    );
    const list = (data.list || []).map((i) => ({
      id: i._id,
      title: i.title,
      method: i.method,
      path: i.path,
    }));
    return { ok: true, list };
  } catch (e) {
    return { ok: false, error: `展开分类失败(${e.message})` };
  }
}

function extractLinks(text) {
  const urls = text.match(/https?:\/\/[^\s)\]"'<>，。、]+/g) || [];
  return urls
    .map((u) => u.replace(/[.,;)】\]]+$/, ''))
    .filter((u) => /\/project\/\d+/.test(u) || /\/interface\/api\//.test(u));
}

async function main() {
  let args = process.argv.slice(2);
  let targets = [];

  if (args[0] === '--extract') {
    const text = readFileSync(0, 'utf-8'); // stdin
    targets = extractLinks(text);
    if (targets.length === 0) {
      console.error('未从输入文本中识别到 yapi 链接');
      process.exit(1);
    }
  } else {
    targets = args;
  }
  if (targets.length === 0) {
    console.error('用法: node yapi-fetch.mjs <url-or-id> [...]  或  cat doc | node yapi-fetch.mjs --extract');
    process.exit(1);
  }

  // 去重
  const seen = new Set();
  const results = [];
  for (const raw of targets) {
    const t = classify(raw);
    const key = `${t.type}:${t.pid}:${t.id || t.raw}`;
    if (seen.has(key)) continue;
    seen.add(key);

    if (t.type === 'interface') {
      results.push({ source: raw, type: 'interface', ...(await fetchInterface(t)) });
    } else if (t.type === 'cat') {
      results.push({ source: raw, type: 'cat', ...(await fetchCat(t)) });
    } else if (t.type === 'project') {
      results.push({
        source: raw,
        type: 'project',
        ok: false,
        error: '项目级链接范围过大，请改用具体接口或分类链接',
      });
    } else {
      results.push({ source: raw, type: 'unknown', ok: false, error: '无法识别的链接/参数' });
    }
  }

  console.log(JSON.stringify(results, null, 2));
  // 有任何失败项 → 退出码 1，让调用方/hook 能感知
  process.exit(results.some((r) => r.ok === false) ? 1 : 0);
}

main();
