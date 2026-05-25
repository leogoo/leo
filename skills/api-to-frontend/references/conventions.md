# 命名与文件组织规范

## 文件组织：新增到现有模块目录

团队按业务模块组织 service 层。新接口的代码**新增到对应模块目录下**，
不为单个接口新建目录，也不为单个接口建 hook。

```
src/service/
├── position/                      # 持仓模块（已存在）
│   ├── getPositionList.ts         # ← 新增：请求函数
│   ├── getPositionList.types.ts   # ← 新增：类型
│   ├── getPositionList.mock.ts    # ← 新增：mock
│   └── ...（该模块已有的其他接口文件）
├── market/                        # 行情模块（已存在）
│   ├── getKline.ts
│   ├── getKline.types.ts
│   ├── getKline.mock.ts
│   └── ...
└── order/                         # 订单模块（已存在）
    └── ...
```

模块归属判断：
- 持仓、保证金相关 → `service/position/`
- 行情、K线、深度、Ticker → `service/market/`
- 订单、成交相关 → `service/order/`
- 账户、资金相关 → `service/account/`
- 不确定时先问用户，不要擅自新建模块目录

## 多接口的共享类型

一个需求内多个接口时，常出现被多个接口共用的类型（如多个持仓接口都返回
`PositionItem`）。这类**共享类型抽到模块级共享文件**，各接口文件 import 它：

```
src/service/position/
├── position.types.ts              # ← 模块共享类型（PositionItem、枚举等）
├── getPositionList.ts
├── getPositionList.types.ts        # 只放本接口独有的 Params/Resp
├── getPositionList.mock.ts
├── getPositionDetail.ts
├── getPositionDetail.types.ts      # import position.types 里的 PositionItem
└── getPositionDetail.mock.ts
```

```typescript
// position.types.ts
export interface PositionItem {
  symbol: string;
  avgPrice: string;
  qty: string;
  pnl: string;
  timestamp: number;
}

// getPositionList.types.ts
import type { PositionItem } from './position.types';
export interface GetPositionListParams { symbol?: string; }
export type GetPositionListResp = PositionItem[];
```

抽取标准：
- ✅ 被 **2 个或以上**接口使用的类型才抽到共享文件
- ❌ 只有 1 个接口用的类型，留在该接口的 `.types.ts` 里，不要过度抽象
- 枚举（OrderSide / OrderStatus / PositionSide 等）天然是共享的，放共享文件

## 命名约定

### 接口语义名 {interfaceName}
用动词 + 名词，camelCase：
- 查询列表：`getPositionList`、`getOrderHistory`
- 查询单条：`getPositionDetail`
- 写操作：`createOrder`、`cancelOrder`（这类只生成类型和 mock）

文件名 = 接口语义名：
- `getPositionList.ts`
- `getPositionList.types.ts`
- `getPositionList.mock.ts`

### 类型命名
- 请求参数：接口名 + `Params`，如 `GetPositionListParams`
- 响应数据：接口名 + `Resp`，如 `GetPositionListResp`
- 列表项：去掉 List/Resp 用单数 + `Item`，如 `PositionItem`

### 请求函数命名
函数名 = 接口语义名，与文件名一致：
```typescript
export function getPositionList(params: GetPositionListParams) { ... }
```

### mock 命名
导出生成函数，名为 `mock` + 接口名首字母大写：
```typescript
export function mockGetPositionList(params?: Partial<GetPositionListParams>) { ... }
```

## 类型规范
- 金额/价格/数量：`string`（后端字符串返回，前端用 formatPrice 处理）
- 时间戳：`number`（毫秒）
- 枚举：const 对象 + as const，不用 TS enum
- 可空：严格按文档标 `?` 或 `| null`
- 列表响应：单独抽出 Item 类型，响应类型引用它
