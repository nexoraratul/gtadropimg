import { useEffect, useRef, useState, type DragEvent, type ChangeEvent } from 'react';
import {
  Upload,
  Copy,
  Check,
  AlertCircle,
  Loader2,
  ImageIcon,
  Download,
  X,
  Info,
} from 'lucide-react';
import { buildApiUrl, HAS_REMOTE_API } from '../lib/config';
import { convertAndResizeToWebp, formatBytes } from '../lib/imageProcessor';
import type { PreparedImage, UploadResponse } from '../types';

interface ImageUploaderProps {
  imageUrl: string;
  authToken: string | null;
  onImageUrlChange: (url: string) => void;
  onUnauthorized: () => void;
}

function isSafeDisplayUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('./') || trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function safeDownloadSlug(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^.]+$/, '');
  const slug = withoutExt
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${slug || 'post-image'}.webp`;
}

export function ImageUploader({
  imageUrl,
  authToken,
  onImageUrlChange,
  onUnauthorized,
}: ImageUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [stage, setStage] = useState<'idle' | 'optimizing' | 'uploading'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [lastPrepared, setLastPrepared] = useState<PreparedImage | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);

  const isBusy = stage !== 'idle';
  const activePreviewSrc = localPreviewUrl ?? (isSafeDisplayUrl(imageUrl) ? imageUrl.trim() : null);
  const downloadFileName = lastPrepared ? safeDownloadSlug(lastPrepared.fileName) : 'post-image.webp';

  useEffect(() => {
    setPreviewFailed(false);
  }, [activePreviewSrc]);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function processImage(file: File) {
    setError(null);
    setCopied(false);

    try {
      setStage('optimizing');
      const prepared = await convertAndResizeToWebp(file);

      if (HAS_REMOTE_API && authToken) {
        setStage('uploading');
        const response = await fetch(buildApiUrl('/api/upload'), {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'image/webp',
            'X-File-Name': encodeURIComponent(safeDownloadSlug(prepared.fileName)),
          },
          body: prepared.blob,
        });

        if (response.status === 401) {
          onUnauthorized();
          return;
        }

        const payload = (await response.json().catch(() => ({}))) as Partial<UploadResponse> & {
          error?: string;
        };

        if (!response.ok || !payload.url) {
          setError(payload.error ?? 'Upload failed. Please try again.');
          return;
        }

        if (localPreviewUrl) {
          URL.revokeObjectURL(localPreviewUrl);
          setLocalPreviewUrl(null);
        }
        setLastPrepared(prepared);
        onImageUrlChange(payload.url);
        return;
      }

      // Static GitHub Pages mode: keep optimized WebP preview in memory and let admin download/commit it
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
      const nextPreviewUrl = URL.createObjectURL(prepared.blob);
      setLocalPreviewUrl(nextPreviewUrl);
      setLastPrepared(prepared);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process image.');
    } finally {
      setStage('idle');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) {
      void processImage(file);
    }
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!isBusy) {
      setIsDragging(true);
    }
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    if (isBusy) return;
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void processImage(file);
    }
  }

  async function handleCopyUrl() {
    const value = imageUrl.trim();
    if (!value) return;

    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      const temp = document.createElement('textarea');
      temp.value = value;
      temp.setAttribute('readonly', '');
      temp.style.position = 'fixed';
      temp.style.left = '-9999px';
      document.body.appendChild(temp);
      temp.select();
      const succeeded = document.execCommand('copy');
      document.body.removeChild(temp);
      if (succeeded) {
        setCopied(true);
      } else {
        setError('Could not copy URL automatically. Please select and copy it manually.');
      }
    }
  }

  function handleUseStaticPath() {
    onImageUrlChange(`./images/${downloadFileName}`);
  }

  function handleClearImage() {
    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
      setLocalPreviewUrl(null);
    }
    setLastPrepared(null);
    setCopied(false);
    onImageUrlChange('');
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <label htmlFor="post-image-url" className="text-sm font-medium text-slate-900">
          Cover Image
        </label>
        <span className="text-xs text-slate-500">
          JPG, PNG, or WebP · Max 1280px wide · Converts to WebP
        </span>
      </div>

      {!HAS_REMOTE_API && (
        <div className="flex items-start gap-2.5 px-3.5 py-2.5 text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg">
          <Info className="w-4 h-4 mt-0.5 shrink-0 text-slate-500" aria-hidden="true" />
          <p className="text-xs leading-relaxed">
            GitHub Pages serves static files only (no server login or uploads). Optimize any JPG, PNG, or WebP below, download the resized <code className="font-mono">.webp</code> into <code className="font-mono">public/images/</code>, and paste its public URL—or set <code className="font-mono">VITE_API_BASE_URL</code> to connect an HTTPS upload backend.
          </p>
        </div>
      )}

      {/* Dropzone */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`relative rounded-lg border border-dashed transition-colors ${
          isDragging
            ? 'border-blue-600 bg-blue-50/60'
            : 'border-slate-300 bg-slate-50/70 hover:bg-slate-50'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          onChange={handleFileChange}
          disabled={isBusy}
          className="sr-only"
          id="cover-image-file-input"
        />

        <div className="px-6 py-7 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-600 shrink-0">
              {isBusy ? (
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" aria-hidden="true" />
              ) : (
                <Upload className="w-4 h-4" aria-hidden="true" />
              )}
            </div>
            <div>
              <p className="text-sm font-medium text-slate-900">
                {stage === 'optimizing'
                  ? 'Resizing and converting to WebP...'
                  : stage === 'uploading'
                    ? 'Uploading image to server...'
                    : HAS_REMOTE_API
                      ? 'Upload a cover image'
                      : 'Optimize a cover image'}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {HAS_REMOTE_API
                  ? 'Drag and drop or select a file. Images resize to max 1280px wide and convert to WebP before upload.'
                  : 'Drag and drop or select a JPG, PNG, or WebP to resize to max 1280px wide and convert to WebP in your browser.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isBusy ? 'Processing...' : 'Choose Image'}</span>
          </button>
        </div>
      </div>

      {lastPrepared && !HAS_REMOTE_API && localPreviewUrl && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-white border border-slate-200 rounded-lg">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 tabular-nums">
            <span className="font-mono font-medium text-slate-900">{downloadFileName}</span>
            <span aria-hidden="true">·</span>
            <span>
              {lastPrepared.width} × {lastPrepared.height} px
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {formatBytes(lastPrepared.originalSize)} → {formatBytes(lastPrepared.optimizedSize)}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleUseStaticPath}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
            >
              <span>Use ./images/ path</span>
            </button>
            <a
              href={localPreviewUrl}
              download={downloadFileName}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download WebP</span>
            </a>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 px-3.5 py-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Post image URL field + copy button */}
      <div>
        <label
          htmlFor="post-image-url"
          className="block text-xs font-medium text-slate-600 mb-1.5"
        >
          Post Image URL
        </label>
        <div className="flex items-stretch gap-2">
          <div className="relative flex-1 min-w-0">
            <input
              id="post-image-url"
              type="text"
              value={imageUrl}
              onChange={(e) => onImageUrlChange(e.target.value)}
              placeholder={
                HAS_REMOTE_API
                  ? 'Upload an image to populate the public image URL'
                  : 'https://username.github.io/repo/images/cover.webp or ./images/cover.webp'
              }
              className="w-full px-3.5 py-2.5 pr-9 text-xs font-mono text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-colors"
            />
            {(imageUrl || localPreviewUrl) && (
              <button
                type="button"
                onClick={handleClearImage}
                aria-label="Clear image"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded transition-colors"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => void handleCopyUrl()}
            disabled={!imageUrl.trim()}
            className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50 disabled:cursor-not-allowed ${
              copied
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                : 'bg-white text-slate-900 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {copied ? (
              <>
                <Check className="w-4 h-4" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>Copy URL</span>
              </>
            )}
          </button>
        </div>

        {lastPrepared && HAS_REMOTE_API && imageUrl && (
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 tabular-nums">
            <span>
              {lastPrepared.width} × {lastPrepared.height} px
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {formatBytes(lastPrepared.originalSize)} → {formatBytes(lastPrepared.optimizedSize)}
            </span>
            <span aria-hidden="true">·</span>
            <span>image/webp</span>
          </div>
        )}
      </div>

      {/* Preview */}
      {activePreviewSrc && (
        <div className="rounded-lg border border-slate-200 bg-slate-100 overflow-hidden">
          {!previewFailed ? (
            <img
              src={activePreviewSrc}
              alt="Post cover preview"
              referrerPolicy="no-referrer"
              onError={() => setPreviewFailed(true)}
              className="w-full max-h-80 object-cover block"
            />
          ) : (
            <div className="py-12 px-6 flex flex-col items-center justify-center text-center text-slate-500">
              <ImageIcon className="w-6 h-6 mb-2 text-slate-400" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-700">Preview unavailable</p>
              <p className="text-xs text-slate-500 mt-1">
                Verify the image URL is reachable after publishing to GitHub Pages.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
