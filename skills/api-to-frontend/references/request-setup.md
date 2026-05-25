# 团队 request 封装说明

> 这是模板说明，实际接入时请把 import 路径和 API 改成你们项目真实的封装。

## 已封装的 request 实例
团队已封装统一的请求实例，位于 `@/utils/request`。
它已经处理了：baseURL、token 注入、统一错误提示、响应解包、超时与重试。

## 正确用法
```typescript
import { request } from '@/utils/request';

export function getPositionList(params: GetPositionListParams) {
  return request.get<PositionItem[]>('/position/list', { params });
}

// POST 示例
export function getOrderHistory(params: GetOrderHistoryParams) {
  return request.post<GetOrderHistoryResp>('/order/history', params);
}
```

## 禁止
- ❌ 不要 import axios 自己创建实例
- ❌ 不要自己写 baseURL
- ❌ 不要在请求函数里写 try/catch 做错误提示（拦截器已统一处理）
- ❌ 不要自己写 token 注入逻辑
- ❌ 不要自己包装 loading 状态

## 响应说明
request 已经解包了后端的 `{ code, data, msg }` 结构，
请求函数的泛型直接写 `data` 的类型即可，**不要再包 `ApiResponse<T>`**。

例：后端返回 `{ code: 0, data: PositionItem[], msg: 'ok' }`
请求函数写 `request.get<PositionItem[]>(...)`，泛型就是 `PositionItem[]`。
