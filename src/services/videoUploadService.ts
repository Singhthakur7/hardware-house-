export const CLOUDINARY_CLOUD_NAME = 'dibcnnwfe';
export const CLOUDINARY_UPLOAD_PRESET = 'Hardware House video';
export const CLOUDINARY_VIDEO_UPLOAD_ENDPOINT = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/video/upload`;
export const MAX_PACKING_VIDEO_MB = 25;
export const MAX_PACKING_VIDEO_BYTES = MAX_PACKING_VIDEO_MB * 1024 * 1024; // 25 MB

export interface PackingVideoUploadResult {
  secureUrl: string;
  publicId: string;
  fileName: string;
}

/**
 * Uploads a Vendor Packing Video directly to Cloudinary using XMLHttpRequest
 * so we can report real-time upload progress (0% -> 100%).
 */
export function uploadPackingVideoToCloudinary(
  file: File,
  onProgress?: (percent: number) => void
): Promise<PackingVideoUploadResult> {
  return new Promise((resolve, reject) => {
    if (file.size > MAX_PACKING_VIDEO_BYTES) {
      reject(
        new Error(
          'Video file exceeds the 25 MB limit. Please record or select a shorter packing video (under 25 MB).'
        )
      );
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', CLOUDINARY_VIDEO_UPLOAD_ENDPOINT, true);
    xhr.timeout = 180000; // 3-minute safety timeout

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const pct = Math.min(
          99,
          Math.max(1, Math.round((event.loaded / event.total) * 100))
        );
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as {
            secure_url?: string;
            url?: string;
            public_id?: string;
          };
          const secureUrl = parsed.secure_url || parsed.url || '';
          const publicId = parsed.public_id || '';
          if (!secureUrl) {
            reject(
              new Error('Video upload did not return a valid playback link.')
            );
            return;
          }
          onProgress?.(100);
          resolve({
            secureUrl,
            publicId,
            fileName: file.name,
          });
        } catch {
          reject(new Error('Unable to process video upload response.'));
        }
      } else {
        reject(
          new Error(
            'Unable to upload packing video right now. Please check your connection and try again.'
          )
        );
      }
    };

    xhr.onerror = () => {
      reject(
        new Error(
          'Network error while uploading packing video. Please try again.'
        )
      );
    };

    xhr.ontimeout = () => {
      reject(
        new Error(
          'Video upload timed out. Please check your internet connection and try a shorter clip.'
        )
      );
    };

    xhr.onabort = () => {
      reject(new Error('Video upload was cancelled. Please try again.'));
    };

    xhr.send(formData);
  });
}
