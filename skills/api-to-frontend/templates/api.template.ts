// {{module}}/{{interfaceName}}.ts
// 由 api-to-frontend skill 生成，请人工 review
//
// 占位说明（生成时替换并删除本段）：
//   {{interfaceName}}  接口语义名，如 getPositionList
//   {{Module}}         对应 PascalCase，如 GetPositionList
//   {{method}}         get / post
//   {{path}}           接口路径，如 /position/list

import { request } from '@/utils/request';
import type {
  {{Module}}Params,
  {{Module}}Resp,
} from './{{interfaceName}}.types';

/**
 * {{接口中文说明}}
 * {{METHOD}} {{path}}
 */
export function {{interfaceName}}(params: {{Module}}Params) {
  // GET 用 { params }，POST 直接传 body
  return request.get<{{Module}}Resp>('{{path}}', { params });
}

// 请求函数内不写 try/catch —— 错误由 request 拦截器统一处理。
// 不写 baseURL、token、loading —— 团队 request 已封装。
