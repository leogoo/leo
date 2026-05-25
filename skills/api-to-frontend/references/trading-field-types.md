# 交易领域字段类型映射

后端文档里这些字段，统一用下表的前端类型，不要照搬文档的原始类型（尤其文档写 number 时）。

| 字段含义 | 常见字段名 | 前端类型 | 说明 |
|---------|-----------|---------|------|
| 价格 | price, open, high, low, close, avgPrice | string | 防精度丢失 |
| 数量/手数 | volume, amount, qty, size, quantity | string | 同上 |
| 金额 | turnover, value, balance, margin, pnl | string | 同上 |
| 涨跌幅 | changePercent, pctChange, change | string | 百分比，带符号 |
| 时间戳 | timestamp, ts, time, createTime | number | 毫秒 |
| 买卖方向 | side, direction | OrderSide | 枚举 |
| 订单状态 | status, orderStatus, state | OrderStatus | 枚举 |
| 持仓方向 | posSide, positionSide | PositionSide | 枚举 |
| 交易对/品种 | symbol, instId, instrument | string | 如 'BTC-USDT' |

## 为什么金额字段坚持用 string
JS 的 number 是 IEEE 754 双精度浮点，做金额运算会丢精度
（如 `0.1 + 0.2 !== 0.3`，大数值或小数点后多位时尤甚）。
交易系统对金额零容忍，因此：后端用字符串返回，前端用 BigNumber/decimal.js 处理，
全程不让金额经过原生 number 运算。类型层面就用 string 锁死。

## 常用枚举定义（生成类型时若用到，按此定义）
```typescript
export const OrderSide = { BUY: 'buy', SELL: 'sell' } as const;
export type OrderSide = typeof OrderSide[keyof typeof OrderSide];

export const OrderStatus = {
  PENDING: 'pending',
  PARTIAL: 'partial',
  FILLED: 'filled',
  CANCELLED: 'cancelled',
} as const;
export type OrderStatus = typeof OrderStatus[keyof typeof OrderStatus];

export const PositionSide = { LONG: 'long', SHORT: 'short' } as const;
export type PositionSide = typeof PositionSide[keyof typeof PositionSide];
```

## mock 数据的领域逻辑约束
- K线：`high >= max(open, close)`，`low <= min(open, close)`
- 价格序列用随机游走（下一个价格在上一个基础上小幅波动），不要每个点纯随机
- 成交量与价格波动幅度正相关
- pnl（盈亏）可正可负，与持仓方向和价格变动一致
- 金额字段生成字符串，保留合理小数位（价格 2-8 位，数量按品种）
