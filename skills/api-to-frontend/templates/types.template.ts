// {{module}}/{{interfaceName}}.types.ts
// 由 api-to-frontend skill 生成，请人工 review
//
// 占位说明（生成时替换并删除本段）：
//   {{Module}}          模块/接口的 PascalCase 名，如 GetPositionList
//   金额/价格/数量字段  一律 string，禁止 number
//   可空字段            严格按文档标 ? 或 | null

// 如果用到枚举，从领域类型映射里引入或就近定义（const + as const）
// import { OrderSide, PositionSide } from '@/service/_shared/enums';

/** 请求参数 */
export interface {{Module}}Params {
  // 按文档填充，例：
  // symbol: string;
  // pageSize?: number;
}

/** 列表项（列表类接口抽出 Item，非列表可省略） */
export interface {{Module}}Item {
  // 价格/金额/数量用 string：使用前用 formatPrice 处理，禁止直接 number 运算
  // symbol: string;
  // avgPrice: string;
  // qty: string;
  // pnl: string;
  // timestamp: number;
}

/** 响应数据（列表类直接用 Item 数组；对象类单独定义字段） */
export type {{Module}}Resp = {{Module}}Item[];
