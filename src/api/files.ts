/**
 * 文件上传
 *
 * ⚠️ **后端 api.html 只有 `GET /files/{fileId}`（查询文件信息），
 * 缺 `POST /files/upload`（上传）** ⇒ 上传接口**暂不实现**，
 * 等后端补齐后再接（见 `docs/后端接口需求文档.md` 9.1）。
 *
 * 期间前端仍可用本地 `file://` URI 占位（见 `utils/imagePicker.ts`）。
 */
import { get } from './client';
import type { ApiFileInfo } from './types';

/**
 * 查询文件信息。
 *
 * @param fileId 文件 ID
 */
export function fetchFileInfo(fileId: string): Promise<ApiFileInfo> {
  return get<ApiFileInfo>(`/files/${encodeURIComponent(fileId)}`);
}

/**
 * 由文件 ID 拼出可访问 URL。
 *
 * 后端返回的 `url` 可能是相对路径 ⇒ 补全成绝对地址。
 */
export function fileUrl(fileId: string, base: string): string {
  if (!fileId) return '';
  if (/^https?:\/\//i.test(fileId)) return fileId;
  return `${base}/${fileId}`;
}

/**
 * ⚠️ **待后端补齐上传接口后启用**
 *
 * 期望签名（见文档 9.1）：
 * ```
 * POST /files/upload
 * Content-Type: multipart/form-data
 * fields: file (binary), scene ('idFront' | 'idBack' | 'voucher' | 'avatar')
 * → { fileId, url, width, height, size, mimeType }
 * ```
 */
export const UPLOAD_SUPPORTED = false;
