import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export interface ExportResult {
  success: boolean;
  canceled?: boolean;
  fileName: string;
  message: string;
  nativeShared?: boolean;
  uri?: string;
}

export interface NativeShareAdapter {
  isNativePlatform: () => boolean;
  writeFile: (options: {
    path: string;
    data: string;
    directory: Directory;
    encoding?: Encoding;
    recursive?: boolean;
  }) => Promise<{ uri: string }>;
  getUri: (options: { path: string; directory: Directory }) => Promise<{ uri: string }>;
  share: (options: {
    title?: string;
    text?: string;
    files?: string[];
    dialogTitle?: string;
  }) => Promise<{ activityType?: string }>;
}

const defaultNativeAdapter: NativeShareAdapter = {
  isNativePlatform: () => Capacitor.isNativePlatform(),
  writeFile: (options) => Filesystem.writeFile(options),
  getUri: (options) => Filesystem.getUri(options),
  share: (options) => Share.share(options),
};

export function sanitizeFileName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[\\/:*?"<>|\u0000-\u001F]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_');
  return cleaned || 'Export_File';
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < len ? bytes[i + 1] : 0;
    const b2 = i + 2 < len ? bytes[i + 2] : 0;

    const triplet = (b0 << 16) | (b1 << 8) | b2;

    out += BASE64_CHARS[(triplet >> 18) & 0x3f];
    out += BASE64_CHARS[(triplet >> 12) & 0x3f];
    out += i + 1 < len ? BASE64_CHARS[(triplet >> 6) & 0x3f] : '=';
    out += i + 2 < len ? BASE64_CHARS[triplet & 0x3f] : '=';
  }
  return out;
}

export interface ExportFilePayload {
  fileName: string;
  mimeType: string;
  bytes?: Uint8Array;
  utf8Text?: string;
  shareTitle?: string;
  shareText?: string;
  shareDialogTitle?: string;
}

function triggerWebDownload(blob: Blob, fileName: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    throw new Error('Browser download API is unavailable in this environment.');
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', fileName);
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

export async function exportBinaryOrTextFile(
  payload: ExportFilePayload,
  adapter: NativeShareAdapter = defaultNativeAdapter
): Promise<ExportResult> {
  const safeFileName = sanitizeFileName(payload.fileName);

  try {
    const hasBytes = payload.bytes instanceof Uint8Array;
    const hasText = typeof payload.utf8Text === 'string';

    if (!hasBytes && !hasText) {
      return {
        success: false,
        fileName: safeFileName,
        message: `Failed to export ${safeFileName}: No file content was generated.`,
      };
    }

    if (hasBytes && payload.bytes!.byteLength === 0) {
      return {
        success: false,
        fileName: safeFileName,
        message: `Failed to export ${safeFileName}: Generated file is empty.`,
      };
    }

    if (adapter.isNativePlatform()) {
      const relativePath = `exports/${safeFileName}`;

      if (hasBytes) {
        const base64Data = uint8ArrayToBase64(payload.bytes!);
        await adapter.writeFile({
          path: relativePath,
          data: base64Data,
          directory: Directory.Cache,
          recursive: true,
        });
      } else {
        await adapter.writeFile({
          path: relativePath,
          data: payload.utf8Text!,
          directory: Directory.Cache,
          encoding: Encoding.UTF8,
          recursive: true,
        });
      }

      const { uri } = await adapter.getUri({
        path: relativePath,
        directory: Directory.Cache,
      });

      if (!uri) {
        throw new Error('Native file URI could not be resolved.');
      }

      try {
        await adapter.share({
          title: payload.shareTitle || safeFileName,
          text: payload.shareText || `Exported ${safeFileName} from Expense Tracker`,
          files: [uri],
          dialogTitle: payload.shareDialogTitle || `Save or Share ${safeFileName}`,
        });

        return {
          success: true,
          fileName: safeFileName,
          nativeShared: true,
          uri,
          message: `${safeFileName} generated and ready to save or share.`,
        };
      } catch (shareErr: any) {
        const msg = String(shareErr?.message || shareErr || '');
        if (/cancel/i.test(msg)) {
          return {
            success: true,
            canceled: true,
            fileName: safeFileName,
            nativeShared: false,
            uri,
            message: `${safeFileName} generated. Share dialog was closed.`,
          };
        }
        throw shareErr;
      }
    }

    // Browser / Desktop WebView download fallback
    const blobPart: BlobPart = hasBytes
      ? (payload.bytes!.buffer.slice(
          payload.bytes!.byteOffset,
          payload.bytes!.byteOffset + payload.bytes!.byteLength
        ) as ArrayBuffer)
      : payload.utf8Text!;
    const blob = new Blob([blobPart], { type: payload.mimeType });
    triggerWebDownload(blob, safeFileName);

    return {
      success: true,
      fileName: safeFileName,
      nativeShared: false,
      message: `${safeFileName} exported successfully.`,
    };
  } catch (err: any) {
    const errMessage = err instanceof Error ? err.message : String(err || 'Unknown export error');
    return {
      success: false,
      fileName: safeFileName,
      message: `Export failed for ${safeFileName}: ${errMessage}`,
    };
  }
}
