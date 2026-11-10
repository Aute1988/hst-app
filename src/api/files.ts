/**
 * 文件上传
 *
 * ## 后端实测（2026-11-09）
 *
 * `POST /files/upload` **可用**，与文档 9.1 完全一致：
 *
 * ```
 * POST /files/upload
 * Content-Type: multipart/form-data
 *
 * fields:
 *   file   (binary)   必填   ← ⚠️ 字段名只认 `file`（`image` / `upload` / `files` 均报 40001）
 *   scene  (string)   可选   ← `idFront` | `idBack` | `voucher` | `avatar`（缺省也返回成功）
 *
 * → {
 *   "code": 0,
 *   "data": {
 *     "fileId": "OSS_00000028",
 *     "url": "http://159.75.129.77:89/storage/upload/xxx.png",
 *     "width": 1, "height": 1, "size": 70, "mimeType": "image/png"
 *   }
 * }
 * ```
 *
 * ⚠️ 返回的 `url` 是**绝对地址**（含 IP），`fileUrl()` 不需要再补 base。
 */
import { get, postForm } from './client';
import type { ApiFileInfo } from './types';

/** 上传场景 */
export type UploadScene = 'idFront' | 'idBack' | 'voucher' | 'avatar';

/**
 * 查询文件信息。
 *
 * @param fileId 文件 ID
 */
export function fetchFileInfo(fileId: string): Promise<ApiFileInfo> {
  return get<ApiFileInfo>(`/files/${encodeURIComponent(String(fileId))}`);
}

/**
 * ⚠️ **后端接入** —— 文件元数据**软校验**（`GET /files/{fid}`）。
 *
 * ⚠️ **后端缺陷（2026-11-11 实测）**：
 *   - `GET /files/1`（数字 ID）→ `200 {code:40400 文件不存在}` —— **正常**
 *   - `GET /files/OSS_00000028`（上传返回的 fileId）→ **HTTP 500**（HTML 错误页）
 *   ⇒ 后端上传后**未写入文件记录表**，
 *     与 `POST /fund/deposits` 带 `voucherImageId` 返 500 **同源**。
 *
 * ⚠️ 这里**不抛错**，只返回 `null` ⇒ 由调用方决定提示文案
 *   （避免把一个「诊断性」请求变成阻断流程的失败）。
 */
export async function checkFileInfo(fileId: string): Promise<ApiFileInfo | null> {
  if (!fileId) return null;
  try {
    return await fetchFileInfo(fileId);
  } catch {
    return null;
  }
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
 * 上传文件。
 *
 * @param uri 本地文件 URI（`file://` / `content://` / `data:`）
 * @param scene 上传场景
 * @param mimeType MIME 类型（可从 `expo-file-system` 推断）
 */
export async function uploadFile(
  uri: string,
  scene: UploadScene = 'voucher',
  mimeType = 'image/jpeg',
): Promise<ApiFileInfo> {
  const form = new FormData();
  /**
   * ⚠️ React Native 的 `FormData` 接受 `{ uri, name, type }` 三元组
   *    （Web 端不接受这种形态 ⇒ Web 用 Blob）。
   */
  const isWeb = typeof document !== 'undefined';
  if (isWeb) {
    const blob = await (await fetch(uri)).blob();
    form.append('file', blob, fileNameOf(uri, mimeType));
  } else {
    form.append('file', {
      uri,
      name: fileNameOf(uri, mimeType),
      type: mimeType,
    } as unknown as Blob);
  }
  form.append('scene', scene);
  return postForm<ApiFileInfo>('/files/upload', form);
}

/** 从 URI 推断文件名 */
function fileNameOf(uri: string, mimeType: string): string {
  const clean = uri.split('?')[0];
  const last = clean.split('/').pop() || '';
  if (last && /\.[a-z0-9]+$/i.test(last)) return last;
  const ext = mimeType.split('/')[1] ?? 'jpg';
  return `upload.${ext}`;
}

/** 后端是否支持上传（现已支持） */
export const UPLOAD_SUPPORTED = true;
