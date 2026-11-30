import { INITIAL_CMS_STATE } from '../data/cmsDefaults';
import { CloudinaryMediaSettings } from '../types/cms';
import { isSupportedImageFile, optimizeImageFile } from './galleryStorage';

export interface MediaUploadResult {
  url: string;
  source: 'cloudinary' | 'local';
  mode?: 'signed' | 'unsigned' | 'local';
  publicId?: string;
  bytes?: number;
}

export interface ServerCloudinaryStatus {
  cloudName: string;
  signedReady: boolean;
}

interface SignedUploadParams {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  resourceType: 'image' | 'video';
}

export function getEffectiveCloudinaryConfig(
  media?: Partial<CloudinaryMediaSettings>
): CloudinaryMediaSettings {
  return {
    cloudName: (media?.cloudName ?? INITIAL_CMS_STATE.media.cloudName).trim(),
    uploadPreset: (media?.uploadPreset ?? INITIAL_CMS_STATE.media.uploadPreset).trim(),
    folder: (media?.folder ?? INITIAL_CMS_STATE.media.folder).trim() || 'raasa-stays',
    autoOptimize: media?.autoOptimize ?? INITIAL_CMS_STATE.media.autoOptimize,
  };
}

export function isCloudinaryConfigured(media?: Partial<CloudinaryMediaSettings>): boolean {
  const cfg = getEffectiveCloudinaryConfig(media);
  return cfg.cloudName.length > 0 && cfg.uploadPreset.length > 0;
}

export function isCloudinaryUrl(url: string): boolean {
  return /^https?:\/\/res\.cloudinary\.com\//i.test(url.trim());
}

export function buildCloudinaryOptimizedUrl(
  secureUrl: string,
  options?: { autoOptimize?: boolean; maxWidth?: number }
): string {
  const trimmed = secureUrl.trim();
  if (!trimmed || options?.autoOptimize === false) {
    return trimmed;
  }

  const marker = '/image/upload/';
  const markerIndex = trimmed.indexOf(marker);
  if (markerIndex === -1 || !isCloudinaryUrl(trimmed)) {
    return trimmed;
  }

  const prefix = trimmed.slice(0, markerIndex + marker.length);
  const rest = trimmed.slice(markerIndex + marker.length);
  const firstSegment = rest.split('/')[0] ?? '';

  if (firstSegment.includes('f_auto') || firstSegment.includes('q_auto')) {
    return trimmed;
  }

  const transforms = ['f_auto', 'q_auto'];
  if (options?.maxWidth && options.maxWidth > 0) {
    transforms.push(`w_${Math.round(options.maxWidth)}`, 'c_limit');
  }

  return `${prefix}${transforms.join(',')}/${rest}`;
}

export function buildCloudinaryVideoUrl(
  secureUrl: string,
  options?: { autoOptimize?: boolean }
): string {
  const trimmed = secureUrl.trim();
  if (!trimmed || options?.autoOptimize === false) {
    return trimmed;
  }
  const marker = '/video/upload/';
  const markerIndex = trimmed.indexOf(marker);
  if (markerIndex === -1 || !isCloudinaryUrl(trimmed)) {
    return trimmed;
  }
  const prefix = trimmed.slice(0, markerIndex + marker.length);
  const rest = trimmed.slice(markerIndex + marker.length);
  const firstSegment = rest.split('/')[0] ?? '';
  if (firstSegment.includes('q_auto') || firstSegment.includes('vc_h264')) {
    return trimmed;
  }
  return `${prefix}vc_h264,w_1440,q_auto:best,f_mp4/${rest}`;
}

export async function fetchServerCloudinaryStatus(): Promise<ServerCloudinaryStatus> {
  try {
    const response = await fetch('/api/cloudinary/status');
    if (!response.ok) {
      return { cloudName: INITIAL_CMS_STATE.media.cloudName, signedReady: false };
    }
    const data = (await response.json()) as Partial<ServerCloudinaryStatus>;
    return {
      cloudName: data.cloudName?.trim() || INITIAL_CMS_STATE.media.cloudName,
      signedReady: Boolean(data.signedReady),
    };
  } catch {
    return { cloudName: INITIAL_CMS_STATE.media.cloudName, signedReady: false };
  }
}

async function requestServerUploadSignature(params: {
  folder: string;
  resourceType: 'image' | 'video';
  authToken?: string | null;
}): Promise<SignedUploadParams | null> {
  if (!params.authToken) return null;
  try {
    const status = await fetchServerCloudinaryStatus();
    if (!status.signedReady) {
      return null;
    }

    const response = await fetch('/api/cloudinary/sign', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.authToken}`,
      },
      body: JSON.stringify({
        folder: params.folder,
        resourceType: params.resourceType,
      }),
    });
    if (response.status === 503 || response.status === 404) {
      return null;
    }
    const data = (await response.json().catch(() => null)) as
      | (SignedUploadParams & { error?: string })
      | null;
    if (!response.ok) {
      throw new Error(data?.error || `Cloudinary signature error (HTTP ${response.status})`);
    }
    if (!data?.signature || !data.apiKey || !data.cloudName) {
      return null;
    }
    return data;
  } catch (err) {
    if (err instanceof TypeError) {
      // Static hosting without /api backend
      return null;
    }
    throw err;
  }
}

async function compressImageToBlob(
  file: File,
  maxDimension = 2048,
  quality = 0.88
): Promise<Blob> {
  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    file.type === 'image/gif' ||
    /\.gif$/i.test(file.name)
  ) {
    return file;
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const naturalWidth = img.naturalWidth || 1200;
        const naturalHeight = img.naturalHeight || 800;
        const scale = Math.min(1, maxDimension / Math.max(naturalWidth, naturalHeight));

        if (scale === 1 && file.size <= 1.2 * 1024 * 1024) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }

        const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
        const targetHeight = Math.max(1, Math.round(naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }

        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (blob && (blob.size < file.size || scale < 1)) {
              resolve(blob);
            } else {
              resolve(file);
            }
          },
          'image/webp',
          quality
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

async function postToCloudinaryEndpoint(
  cloudName: string,
  resourceType: 'image' | 'video',
  formData: FormData
): Promise<{ secure_url: string; public_id?: string; bytes?: number }> {
  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/upload`;
  const response = await fetch(endpoint, {
    method: 'POST',
    body: formData,
  });

  const data = (await response.json().catch(() => null)) as {
    secure_url?: string;
    public_id?: string;
    bytes?: number;
    error?: { message?: string };
  } | null;

  if (!response.ok || !data?.secure_url) {
    const reason = data?.error?.message || `HTTP ${response.status}`;
    throw new Error(`Cloudinary upload failed (${reason}).`);
  }

  return {
    secure_url: data.secure_url,
    public_id: data.public_id,
    bytes: data.bytes,
  };
}

export async function uploadImageWithCloudinary(
  file: File,
  options?: {
    media?: Partial<CloudinaryMediaSettings>;
    subfolder?: string;
    maxDimension?: number;
    fallbackToLocal?: boolean;
    authToken?: string | null;
  }
): Promise<MediaUploadResult> {
  if (!isSupportedImageFile(file)) {
    throw new Error(`"${file.name}" is not a supported image format (JPG, PNG, or WebP).`);
  }

  const cfg = getEffectiveCloudinaryConfig(options?.media);
  const maxDim = options?.maxDimension ?? 1920;
  const folderPath = options?.subfolder ? `${cfg.folder}/${options.subfolder}` : cfg.folder;

  // 1. Prefer server-signed upload when admin session token + server secrets are configured
  const signedParams = await requestServerUploadSignature({
    folder: folderPath,
    resourceType: 'image',
    authToken: options?.authToken,
  });

  if (signedParams) {
    const payloadBlob = await compressImageToBlob(file, maxDim, 0.88);
    const formData = new FormData();
    formData.append('file', payloadBlob, file.name || 'raasa-image.webp');
    formData.append('api_key', signedParams.apiKey);
    formData.append('timestamp', String(signedParams.timestamp));
    formData.append('signature', signedParams.signature);
    formData.append('folder', signedParams.folder);

    const uploaded = await postToCloudinaryEndpoint(signedParams.cloudName, 'image', formData);
    return {
      url: buildCloudinaryOptimizedUrl(uploaded.secure_url, {
        autoOptimize: cfg.autoOptimize,
        maxWidth: maxDim,
      }),
      source: 'cloudinary',
      mode: 'signed',
      publicId: uploaded.public_id,
      bytes: uploaded.bytes,
    };
  }

  // 2. Fallback to unsigned upload preset if configured (e.g. static Cloudflare Pages)
  if (isCloudinaryConfigured(cfg)) {
    const payloadBlob = await compressImageToBlob(file, maxDim, 0.88);
    const formData = new FormData();
    formData.append('file', payloadBlob, file.name || 'raasa-image.webp');
    formData.append('upload_preset', cfg.uploadPreset);
    if (folderPath) {
      formData.append('folder', folderPath);
    }

    const uploaded = await postToCloudinaryEndpoint(cfg.cloudName, 'image', formData);
    return {
      url: buildCloudinaryOptimizedUrl(uploaded.secure_url, {
        autoOptimize: cfg.autoOptimize,
        maxWidth: maxDim,
      }),
      source: 'cloudinary',
      mode: 'unsigned',
      publicId: uploaded.public_id,
      bytes: uploaded.bytes,
    };
  }

  // 3. Last-resort local compression fallback unless disallowed
  if (options?.fallbackToLocal === false) {
    throw new Error(
      'Cloudinary signed credentials are not active yet. Sign in to Admin after configuring CLOUDINARY_API_KEY & CLOUDINARY_API_SECRET in Secrets, or add an Unsigned Upload Preset.'
    );
  }

  const localDataUrl = await optimizeImageFile(file, Math.min(maxDim, 1400), 0.82);
  return {
    url: localDataUrl,
    source: 'local',
    mode: 'local',
  };
}

export async function uploadVideoWithCloudinary(
  file: File,
  media?: Partial<CloudinaryMediaSettings>,
  authToken?: string | null
): Promise<MediaUploadResult> {
  const isVideo =
    (file.type && file.type.startsWith('video/')) || /\.(mp4|webm|mov|m4v)$/i.test(file.name);
  if (!isVideo) {
    throw new Error(`"${file.name}" is not a supported video file (MP4, WebM, or MOV).`);
  }

  const cfg = getEffectiveCloudinaryConfig(media);
  const folderPath = `${cfg.folder}/cinema`;

  const signedParams = await requestServerUploadSignature({
    folder: folderPath,
    resourceType: 'video',
    authToken,
  });

  if (signedParams) {
    const formData = new FormData();
    formData.append('file', file, file.name || 'raasa-cinema.mp4');
    formData.append('api_key', signedParams.apiKey);
    formData.append('timestamp', String(signedParams.timestamp));
    formData.append('signature', signedParams.signature);
    formData.append('folder', signedParams.folder);

    const uploaded = await postToCloudinaryEndpoint(signedParams.cloudName, 'video', formData);
    return {
      url: buildCloudinaryVideoUrl(uploaded.secure_url, { autoOptimize: cfg.autoOptimize }),
      source: 'cloudinary',
      mode: 'signed',
      publicId: uploaded.public_id,
      bytes: uploaded.bytes,
    };
  }

  if (!isCloudinaryConfigured(cfg)) {
    throw new Error(
      'Cloudinary signed credentials or an Unsigned Upload Preset are required before uploading video reels.'
    );
  }

  const formData = new FormData();
  formData.append('file', file, file.name || 'raasa-cinema.mp4');
  formData.append('upload_preset', cfg.uploadPreset);
  formData.append('folder', folderPath);

  const uploaded = await postToCloudinaryEndpoint(cfg.cloudName, 'video', formData);
  return {
    url: buildCloudinaryVideoUrl(uploaded.secure_url, { autoOptimize: cfg.autoOptimize }),
    source: 'cloudinary',
    mode: 'unsigned',
    publicId: uploaded.public_id,
    bytes: uploaded.bytes,
  };
}

export async function testCloudinaryConnection(
  media: Partial<CloudinaryMediaSettings>,
  authToken?: string | null
): Promise<{ ok: boolean; url?: string; mode?: 'signed' | 'unsigned'; error?: string }> {
  const cfg = getEffectiveCloudinaryConfig(media);

  // 1x1 transparent PNG
  const pngBytes = new Uint8Array([
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0,
    0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 96, 0, 0, 0, 2, 0, 1, 226,
    33, 188, 51, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
  ]);
  const testBlob = new Blob([pngBytes], { type: 'image/png' });

  try {
    const signedParams = await requestServerUploadSignature({
      folder: `${cfg.folder}/_verify`,
      resourceType: 'image',
      authToken,
    });

    if (signedParams) {
      const formData = new FormData();
      formData.append('file', testBlob, 'raasa-cloudinary-check.png');
      formData.append('api_key', signedParams.apiKey);
      formData.append('timestamp', String(signedParams.timestamp));
      formData.append('signature', signedParams.signature);
      formData.append('folder', signedParams.folder);

      const uploaded = await postToCloudinaryEndpoint(signedParams.cloudName, 'image', formData);
      return {
        ok: true,
        mode: 'signed',
        url: buildCloudinaryOptimizedUrl(uploaded.secure_url, { autoOptimize: cfg.autoOptimize }),
      };
    }

    if (!cfg.cloudName || !cfg.uploadPreset) {
      return {
        ok: false,
        error:
          'Server secrets (CLOUDINARY_API_KEY & CLOUDINARY_API_SECRET) are not configured, and no Unsigned Upload Preset is entered.',
      };
    }

    const formData = new FormData();
    formData.append('file', testBlob, 'raasa-cloudinary-check.png');
    formData.append('upload_preset', cfg.uploadPreset);
    formData.append('folder', `${cfg.folder}/_verify`);

    const uploaded = await postToCloudinaryEndpoint(cfg.cloudName, 'image', formData);
    return {
      ok: true,
      mode: 'unsigned',
      url: buildCloudinaryOptimizedUrl(uploaded.secure_url, { autoOptimize: cfg.autoOptimize }),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error reaching Cloudinary API.',
    };
  }
}
