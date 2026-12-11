import React, { useState } from 'react';
import { ImagePlus, Link2, Star, X, Loader2 } from 'lucide-react';
import { uploadImageToSupabaseStorage } from '../lib/supabaseClient';
import { sanitizeImageUrl } from '../config';

interface MultiImageUploaderProps {
  images: string[];
  onChange: (nextImages: string[]) => void;
  maxImages?: number;
  variant?: 'dark' | 'light';
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const MultiImageUploader: React.FC<MultiImageUploaderProps> = ({
  images,
  onChange,
  maxImages = 6,
  variant = 'dark',
  onNotify,
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});

  const isDark = variant === 'dark';
  const remaining = Math.max(0, maxImages - images.length);

  const handleFilesSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    if (remaining <= 0) {
      onNotify?.(`Maximum ${maxImages} product photos allowed.`, 'info');
      return;
    }

    const toUpload = files.slice(0, remaining);
    setIsUploading(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of toUpload) {
        if (!file.type.startsWith('image/')) continue;
        if (file.size > 6 * 1024 * 1024) {
          onNotify?.(
            `Skipped ${file.name} (exceeds 6 MB limit).`,
            'error'
          );
          continue;
        }
        const url = await uploadImageToSupabaseStorage(file, 'products');
        const cleaned = sanitizeImageUrl(url);
        if (cleaned) uploadedUrls.push(cleaned);
      }

      if (uploadedUrls.length > 0) {
        const merged = [...images];
        uploadedUrls.forEach((u) => {
          if (!merged.includes(u) && merged.length < maxImages) {
            merged.push(u);
          }
        });
        onChange(merged);
        onNotify?.(
          `Uploaded ${uploadedUrls.length} product photo${
            uploadedUrls.length > 1 ? 's' : ''
          }!`,
          'success'
        );
      }
    } catch {
      onNotify?.(
        'Could not upload image. You can paste a direct photo link below.',
        'error'
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleAddUrl = () => {
    const cleaned = sanitizeImageUrl(urlInput.trim());
    if (!cleaned) {
      onNotify?.('Please enter a valid image URL (https://...).', 'error');
      return;
    }
    if (images.includes(cleaned)) {
      onNotify?.('This photo is already added.', 'info');
      setUrlInput('');
      return;
    }
    if (images.length >= maxImages) {
      onNotify?.(`Maximum ${maxImages} product photos allowed.`, 'info');
      return;
    }
    onChange([...images, cleaned]);
    setUrlInput('');
  };

  const handleSetPrimary = (index: number) => {
    if (index === 0 || index < 0 || index >= images.length) return;
    const next = [...images];
    const [picked] = next.splice(index, 1);
    next.unshift(picked);
    onChange(next);
  };

  const handleRemove = (index: number) => {
    const next = images.filter((_, i) => i !== index);
    onChange(next);
  };

  return (
    <div
      className={`rounded-xl border p-3.5 space-y-3 ${
        isDark
          ? 'bg-neutral-950 border-neutral-800'
          : 'bg-neutral-50 border-neutral-200'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p
            className={`text-xs font-bold ${
              isDark ? 'text-white' : 'text-neutral-900'
            }`}
          >
            Product Photos ({images.length}/{maxImages})
          </p>
          <p
            className={`text-[11px] ${
              isDark ? 'text-neutral-400' : 'text-neutral-500'
            }`}
          >
            Upload up to {maxImages} photos. Click any photo to set it as Cover /
            Primary image.
          </p>
        </div>

        <label
          className={`h-9 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition ${
            isDark
              ? 'bg-[#E85D1A] hover:bg-[#D45012] text-white'
              : 'bg-slate-900 hover:bg-slate-800 text-white'
          } ${
            isUploading || remaining === 0
              ? 'opacity-50 pointer-events-none'
              : ''
          }`}
        >
          {isUploading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <ImagePlus className="w-3.5 h-3.5" />
          )}
          <span>
            {isUploading
              ? 'Uploading...'
              : remaining === 0
              ? `Max ${maxImages} Reached`
              : 'Upload Photos'}
          </span>
          <input
            type="file"
            accept="image/*"
            multiple
            disabled={isUploading || remaining === 0}
            onChange={handleFilesSelected}
            className="hidden"
          />
        </label>
      </div>

      {/* Add Photo via URL */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Link2
            className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${
              isDark ? 'text-neutral-500' : 'text-neutral-400'
            }`}
          />
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddUrl();
              }
            }}
            placeholder="Paste image URL (https://...) and click Add"
            disabled={remaining === 0}
            className={`w-full h-9 pl-8 pr-3 rounded-lg border text-xs focus:outline-none focus:border-[#E85D1A] ${
              isDark
                ? 'bg-neutral-900 border-neutral-800 text-white placeholder:text-neutral-500'
                : 'bg-white border-neutral-200 text-neutral-900 placeholder:text-neutral-400'
            }`}
          />
        </div>
        <button
          type="button"
          onClick={handleAddUrl}
          disabled={!urlInput.trim() || remaining === 0}
          className={`h-9 px-3 rounded-lg text-xs font-bold shrink-0 disabled:opacity-40 ${
            isDark
              ? 'bg-neutral-800 hover:bg-neutral-700 text-white'
              : 'bg-white border border-neutral-300 hover:bg-neutral-100 text-neutral-800'
          }`}
        >
          Add URL
        </button>
      </div>

      {/* Thumbnail Preview Grid */}
      {images.length > 0 ? (
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 pt-1">
          {images.map((url, idx) => {
            const isPrimary = idx === 0;
            return (
              <div
                key={`${url}-${idx}`}
                className={`relative group rounded-xl overflow-hidden border-2 aspect-square cursor-pointer transition ${
                  isPrimary
                    ? 'border-[#E85D1A] ring-2 ring-orange-500/25'
                    : isDark
                    ? 'border-neutral-800 hover:border-neutral-600'
                    : 'border-neutral-200 hover:border-neutral-400'
                } ${isDark ? 'bg-neutral-900' : 'bg-white'}`}
                onClick={() => handleSetPrimary(idx)}
                title={
                  isPrimary
                    ? 'Primary Cover Image'
                    : 'Click to set as Cover / Primary Image'
                }
              >
                {failedUrls[url] ? (
                  <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center">
                    <ImagePlus
                      className={`w-5 h-5 ${
                        isDark ? 'text-neutral-600' : 'text-neutral-400'
                      }`}
                    />
                    <span
                      className={`text-[9px] mt-1 font-semibold ${
                        isDark ? 'text-neutral-500' : 'text-neutral-500'
                      }`}
                    >
                      Image Error
                    </span>
                  </div>
                ) : (
                  <img
                    src={url}
                    alt={`Product photo ${idx + 1}`}
                    onError={() =>
                      setFailedUrls((prev) => ({ ...prev, [url]: true }))
                    }
                    className="w-full h-full object-contain p-1"
                  />
                )}

                {isPrimary ? (
                  <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-[#E85D1A] text-white text-[9px] font-extrabold inline-flex items-center gap-0.5 shadow-xs">
                    <Star className="w-2.5 h-2.5 fill-current" />
                    Cover
                  </span>
                ) : (
                  <span className="absolute bottom-1 left-1 right-1 text-center px-1 py-0.5 rounded bg-black/70 text-white text-[9px] font-bold opacity-0 group-hover:opacity-100 transition">
                    Set Cover
                  </span>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRemove(idx);
                  }}
                  aria-label="Remove image"
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow-sm"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <div
          className={`rounded-lg border border-dashed py-4 px-3 text-center text-[11px] ${
            isDark
              ? 'border-neutral-800 text-neutral-500'
              : 'border-neutral-300 text-neutral-500'
          }`}
        >
          No product photos added yet. Upload photos or paste a URL above.
        </div>
      )}
    </div>
  );
};
