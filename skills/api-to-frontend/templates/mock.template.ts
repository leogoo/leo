// {{module}}/{{interfaceName}}.mock.ts
// 由 api-to-frontend skill 生成，请人工 review
//
// mock 导出生成函数，便于按参数生成不同数据。
// 交易数据要符合逻辑（见下方 helper），不要纯随机。

import type {
  {{Module}}Params,
  {{Module}}Item,
  {{Module}}Resp,
} from './{{interfaceName}}.types';

// ---- 通用 helper（生成数值字符串、随机游走价格）----

/** 生成价格字符串，保留 decimals 位小数 */
function price(value: number, decimals = 2): string {
  return value.toFixed(decimals);
}

/** 随机游走：在基准价上下小幅波动，保证序列连续性 */
function randomWalk(start: number, steps: number, volatility = 0.01): number[] {
  const out: number[] = [];
  let cur = start;
  for (let i = 0; i < steps; i++) {
    const change = cur * volatility * (Math.random() * 2 - 1);
    cur = Math.max(0.0001, cur + change);
    out.push(cur);
  }
  return out;
}

// ---- mock 生成函数 ----

export function mock{{Module}}(
  params?: Partial<{{Module}}Params>,
): {{Module}}Resp {
  const count = 20;
  const basePrice = 30000;
  const walk = randomWalk(basePrice, count);

  const list: {{Module}}Item[] = walk.map((p, i) => ({
    // 按真实字段填充，金额/价格用 price() 生成字符串：
    // symbol: params?.symbol ?? 'BTC-USDT',
    // avgPrice: price(p),
    // qty: price(Math.random() * 10, 4),
    // pnl: price((p - basePrice) * 0.1),     // 盈亏与价格变动一致
    // timestamp: Date.now() - (count - i) * 60_000,
  }) as {{Module}}Item);

  return list;
}

// K线类专用：保证 high >= max(open,close)，low <= min(open,close)
// export function mockKlineItem(open: number, close: number) {
//   const high = Math.max(open, close) * (1 + Math.random() * 0.01);
//   const low = Math.min(open, close) * (1 - Math.random() * 0.01);
//   return { open: price(open), high: price(high), low: price(low), close: price(close) };
// }
