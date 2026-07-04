/**
 * CDP Fetch — 通过 Chrome CDP 复用用户登录态拉取 URL
 *
 * 用法: node fetch.js <URL> [--setup] [--no-proxy]
 */

const { chromium } = require('playwright');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { execSync } = require('child_process');

// ---- 参数 ----
const args = process.argv.slice(2);
const url = args.find(a => a.startsWith('http://'));
const setup = args.includes('--setup');
const noProxy = args.includes('--no-proxy');
const proxyIdx = args.indexOf('--proxy');
const proxy = proxyIdx >= 0 ? args[proxyIdx + 1] : (process.env.HTTP_PROXY || process.env.http_proxy || 'http://127.0.0.1:7897');

if (!url && !setup) {
  console.error('Usage: node fetch.js <URL> [--setup] [--no-proxy]');
  process.exit(1);
}

const CDP_URL = 'http://localhost:9222';
const CDP_DATA_DIR = path.join(os.homedir(), '.claude', 'chrome-cdp-data');
const CHROME_PROFILE = path.join(os.homedir(), 'Library', 'Application Support', 'Google', 'Chrome');
const CHROME_BIN = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// ---- 工具 ----
function sh(cmd) {
  try { return execSync(cmd, { encoding: 'utf-8', stdio: 'pipe' }).trim(); }
  catch { return ''; }
}

async function cdpAvailable() {
  try {
    const resp = await fetch(`${CDP_URL}/json/version`);
    const json = await resp.json();
    return !!json.Browser;
  } catch { return false; }
}

function isAuthError(body) {
  if (!body || body.length === 0) return true;
  try {
    const json = JSON.parse(body);
    if (json.errcode === 40011) return true;
    if (json.code === 401 || json.status === 401) return true;
  } catch {}
  return false;
}

function extractJSON(body) {
  try { return JSON.stringify(JSON.parse(body), null, 2); }
  catch { return body; }
}

// ---- Setup: 复制 profile 并 CDP 启动 Chrome ----
async function doSetup() {
  console.error('[cdp-fetch] Setting up Chrome CDP...');

  console.error('[cdp-fetch] Closing Chrome...');
  sh('pkill -9 -f "Google Chrome" 2>/dev/null');
  await new Promise(r => setTimeout(r, 2000));

  console.error('[cdp-fetch] Syncing profile (incremental, fast after first time)...');
  fs.mkdirSync(CDP_DATA_DIR, { recursive: true });
  sh(`rsync -a --exclude 'History' --exclude 'Cache' --exclude 'Code Cache' --exclude 'GPUCache' --exclude 'GCM Store' --exclude 'Extension*' --exclude 'Service Worker' --exclude 'IndexedDB' --exclude 'Local Storage' --exclude 'Session Storage' --exclude 'shared_proto_db' --exclude 'Favicons' --exclude 'Web Data' "${CHROME_PROFILE}/" "${CDP_DATA_DIR}/"`);

  console.error('[cdp-fetch] Launching Chrome with CDP...');
  execSync(`"${CHROME_BIN}" --remote-debugging-port=9222 --user-data-dir="${CDP_DATA_DIR}" --no-first-run --no-default-browser-check`, { stdio: 'ignore', detached: true });
  await new Promise(r => setTimeout(r, 3000));

  if (await cdpAvailable()) {
    console.error('[cdp-fetch] ✅ Chrome CDP is ready');
  } else {
    console.error('[cdp-fetch] ❌ Failed to start Chrome CDP');
    process.exit(1);
  }
}

// ---- 主流程 ----
(async () => {
  if (setup) {
    await doSetup();
    if (!url) process.exit(0);
  }

  if (!await cdpAvailable()) {
    console.error('[cdp-fetch] CDP not available. Run with --setup first:');
    console.error('[cdp-fetch]   node ~/.claude/skills/cdp-fetch/fetch.js --setup');
    process.exit(1);
  }

  console.error('[cdp-fetch] Connecting to Chrome CDP...');
  const browser = await chromium.connectOverCDP(CDP_URL);
  const contexts = browser.contexts();
  if (!contexts.length) {
    console.error('[cdp-fetch] No browser contexts');
    process.exit(1);
  }

  const page = await contexts[0].newPage();

  console.error(`[cdp-fetch] Fetching: ${url}`);
  const resp = await page.goto(url, { timeout: 30000, waitUntil: 'commit' });
  const body = await resp.text();

  if (isAuthError(body)) {
    console.error('[cdp-fetch] ❌ Auth required. Try:');
    console.error('[cdp-fetch]   1. Login at the site in Chrome, then re-run --setup');
    console.error('[cdp-fetch]   2. Or login directly in the CDP Chrome window');
    await page.close();
    process.exit(1);
  }

  console.log(extractJSON(body));
  await page.close();
})().catch(e => {
  console.error(`[cdp-fetch] Error: ${e.message}`);
  process.exit(1);
});
