import { useEffect, useRef, useState, type DragEvent, type ChangeEvent } from 'react';
import {
  Upload,
  Copy,
  Check,
  AlertCircle,
  Loader2,
  ImageIcon,
  Download,
  ExternalLink,
  X,
} from 'lucide-react';
import {
  buildApiUrl,
  buildPublicImageUrl,
  GITHUB_REPO_IMAGES_UPLOAD_URL,
  HAS_REMOTE_API,
  isValidPublicHttpUrl,
} from '../lib/config';
import { convertAndResizeToWebp, formatBytes } from '../lib/imageProcessor';
import type { PreparedImage, UploadResponse } from '../types';

interface ImageUploaderProps {
  imageUrl: string;
  postTitle: string;
  authToken: string | null;
  onImageUrlChange: (url: string) => void;
  onUnauthorized: () => void;
}

type CopyTarget = 'url' | 'html' | 'md' | null;

function createUniqueWebpFileName(originalName: string): string {
  const withoutExt = originalName.replace(/\.[^.]+$/, '');
  const slug = withoutExt
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const randomBytes = new Uint8Array(4);
  crypto.getRandomValues(randomBytes);
  const suffix = Array.from(randomBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${slug || 'image'}-${suffix}.webp`;
}

function sanitizeAltText(value: string): string {
  const cleaned = value.replace(/["<>[\]]/g, '').trim();
  return cleaned || 'Post image';
}

export function ImageUploader({
  imageUrl,
  postTitle,
  authToken,
  onImageUrlChange,
  onUnauthorized,
}: ImageUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [stage, setStage] = useState<'idle' | 'optimizing' | 'uploading'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<CopyTarget>(null);
  const [lastPrepared, setLastPrepared] = useState<PreparedImage | null>(null);
  const [generatedFileName, setGeneratedFileName] = useState<string | null>(null);
  // Used strictly for in-memory preview & download button before file is pushed to GitHub — NEVER saved as imageUrl
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);

  const isBusy = stage !== 'idle';
  const validPublicUrl = isValidPublicHttpUrl(imageUrl) ? imageUrl.trim() : '';
  const safeAlt = sanitizeAltText(postTitle);
  const htmlEmbedCode = validPublicUrl
    ? `<img src="${validPublicUrl}" alt="${safeAlt}" loading="lazy" />`
    : '';
  const markdownEmbedCode = validPublicUrl ? `![${safeAlt}](${validPublicUrl})` : '';

  // Preview uses the saved public HTTPS URL when no freshly generated local file is pending publish
  const previewSrc = localPreviewUrl ?? (validPublicUrl || null);
  const isShowingLocalPendingPreview = Boolean(localPreviewUrl && !HAS_REMOTE_API);

  useEffect(() => {
    setPreviewFailed(false);
  }, [previewSrc]);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  useEffect(() => {
    if (!copiedTarget) return;
    const timer = window.setTimeout(() => setCopiedTarget(null), 2000);
    return () => window.clearTimeout(timer);
  }, [copiedTarget]);

  async function processImage(file: File) {
    setError(null);
    setCopiedTarget(null);

    try {
      setStage('optimizing');
      const prepared = await convertAndResizeToWebp(file);
      const uniqueFileName = createUniqueWebpFileName(prepared.originalName);

      if (HAS_REMOTE_API && authToken) {
        setStage('uploading');
        const response = await fetch(buildApiUrl('/api/upload'), {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'image/webp',
            'X-File-Name': encodeURIComponent(uniqueFileName),
          },
          body: prepared.blob,
        });

        if (response.status === 401) {
          onUnauthorized();
          return;
        }

        const rawText = await response.text();
        let payload: Partial<UploadResponse> & { error?: string } = {};
        if (rawText) {
          try {
            payload = JSON.parse(rawText) as Partial<UploadResponse> & { error?: string };
          } catch {
            payload = { error: rawText.slice(0, 300) };
          }
        }

        if (!response.ok) {
          const message = payload.error ?? `Upload failed with HTTP ${response.status}.`;
          console.error('[ImageUploader] Upload failed:', response.status, message);
          setError(message);
          return;
        }

        if (!payload.url || !isValidPublicHttpUrl(payload.url)) {
          const message = 'Upload succeeded, but the server did not return a valid public http(s) URL.';
          console.error('[ImageUploader] Invalid URL returned:', payload);
          setError(message);
          return;
        }

        if (localPreviewUrl) {
          URL.revokeObjectURL(localPreviewUrl);
          setLocalPreviewUrl(null);
        }
        setGeneratedFileName(uniqueFileName);
        setLastPrepared(prepared);
        onImageUrlChange(payload.url);
        return;
      }

      // GitHub Pages static mode:
      // Fill the post's image field with the permanent public HTTPS GitHub Pages URL (NEVER blob: or base64!)
      const publicUrl = buildPublicImageUrl(uniqueFileName);
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
      setLocalPreviewUrl(URL.createObjectURL(prepared.blob));
      setGeneratedFileName(uniqueFileName);
      setLastPrepared(prepared);
      onImageUrlChange(publicUrl);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to process image.';
      console.error('[ImageUploader] Error:', message);
      setError(message);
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

  async function copyText(target: Exclude<CopyTarget, null>, value: string) {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedTarget(target);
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
        setCopiedTarget(target);
      } else {
        setError('Could not copy automatically. Select the text in the box and copy it manually.');
      }
    }
  }

  function handleClear() {
    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
      setLocalPreviewUrl(null);
    }
    setLastPrepared(null);
    setGeneratedFileName(null);
    setCopiedTarget(null);
    setError(null);
    onImageUrlChange('');
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <label htmlFor="post-image-url" className="text-sm font-medium text-slate-900">
          Cover Image & Embed Link
        </label>
        <span className="text-xs text-slate-500">
          JPG, PNG, or WebP · Max 1280px wide · Converts to WebP
        </span>
      </div>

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
                    : 'Choose or drop an image'}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {HAS_REMOTE_API
                  ? 'Automatically resized to max 1280px wide, converted to WebP, and uploaded to return a public embed link.'
                  : 'Automatically resized to max 1280px wide, converted to WebP, and assigned a permanent GitHub Pages HTTPS link.'}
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

      {/* Real error display */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 px-3.5 py-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span className="break-words min-w-0">{error}</span>
        </div>
      )}

      {/* 2-step GitHub Pages publish bar after optimizing a new image */}
      {!HAS_REMOTE_API && localPreviewUrl && generatedFileName && (
        <div className="px-4 py-3.5 bg-blue-50/70 border border-blue-200 rounded-lg space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-900">
              To make this link live for your site and other websites, publish{' '}
              <code className="font-mono">{generatedFileName}</code> to{' '}
              <code className="font-mono">public/images/</code> on GitHub:
            </p>
            {lastPrepared && (
              <span className="text-xs text-slate-600 tabular-nums">
                {lastPrepared.width} × {lastPrepared.height} px ·{' '}
                {formatBytes(lastPrepared.originalSize)} → {formatBytes(lastPrepared.optimizedSize)}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={localPreviewUrl}
              download={generatedFileName}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>1. Download WebP</span>
            </a>

            <a
              href={GITHUB_REPO_IMAGES_UPLOAD_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>2. Upload to GitHub (public/images/)</span>
            </a>
          </div>
        </div>
      )}

      {/* Read-only Direct Public URL box + Copy link button */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <label htmlFor="post-image-url" className="block text-xs font-medium text-slate-700">
            Direct Embed URL (public HTTPS link)
          </label>
          {imageUrl && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 transition-colors"
            >
              <X className="w-3 h-3" aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
        </div>

        <div className="flex items-stretch gap-2">
          <input
            id="post-image-url"
            type="url"
            readOnly
            value={validPublicUrl}
            placeholder="Select an image above to generate its public embed link"
            className="flex-1 min-w-0 px-3.5 py-2.5 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 select-all transition-colors"
          />

          <button
            type="button"
            onClick={() => void copyText('url', validPublicUrl)}
            disabled={!validPublicUrl}
            className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50 disabled:cursor-not-allowed ${
              copiedTarget === 'url'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                : 'bg-white text-slate-900 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {copiedTarget === 'url' ? (
              <>
                <Check className="w-4 h-4" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>Copy link</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Ready-to-embed HTML & Markdown snippets for embedding on any website */}
      {validPublicUrl && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="embed-html-code" className="block text-xs font-medium text-slate-600 mb-1">
              HTML embed code
            </label>
            <div className="flex items-stretch gap-1.5">
              <input
                id="embed-html-code"
                type="text"
                readOnly
                value={htmlEmbedCode}
                className="flex-1 min-w-0 px-3 py-2 text-xs font-mono text-slate-800 bg-slate-50 border border-slate-300 rounded-lg select-all focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="button"
                onClick={() => void copyText('html', htmlEmbedCode)}
                className={`inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  copiedTarget === 'html'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                    : 'bg-white text-slate-900 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {copiedTarget === 'html' ? (
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{copiedTarget === 'html' ? 'Copied' : 'Copy HTML'}</span>
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="embed-md-code" className="block text-xs font-medium text-slate-600 mb-1">
              Markdown embed code
            </label>
            <div className="flex items-stretch gap-1.5">
              <input
                id="embed-md-code"
                type="text"
                readOnly
                value={markdownEmbedCode}
                className="flex-1 min-w-0 px-3 py-2 text-xs font-mono text-slate-800 bg-slate-50 border border-slate-300 rounded-lg select-all focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="button"
                onClick={() => void copyText('md', markdownEmbedCode)}
                className={`inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  copiedTarget === 'md'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                    : 'bg-white text-slate-900 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {copiedTarget === 'md' ? (
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{copiedTarget === 'md' ? 'Copied' : 'Copy MD'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Preview */}
      {previewSrc && (
        <div className="rounded-lg border border-slate-200 bg-slate-100 overflow-hidden">
          {!previewFailed ? (
            <>
              <img
                src={previewSrc}
                alt={safeAlt}
                referrerPolicy="no-referrer"
                onError={() => setPreviewFailed(true)}
                className="w-full max-h-80 object-cover block"
              />
              <div className="px-3.5 py-2 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  {isShowingLocalPendingPreview
                    ? 'Local preview (publish the downloaded .webp file so the HTTPS link goes live)'
                    : 'Live public image preview'}
                </span>
                {lastPrepared && (
                  <span className="tabular-nums">
                    {lastPrepared.width} × {lastPrepared.height} px · image/webp
                  </span>
                )}
              </div>
            </>
          ) : (
            <div className="py-12 px-6 flex flex-col items-center justify-center text-center text-slate-500">
              <ImageIcon className="w-6 h-6 mb-2 text-slate-400" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-700">Live image not reachable yet</p>
              <p className="text-xs text-slate-500 mt-1 max-w-md">
                {HAS_REMOTE_API
                  ? 'Verify the returned public URL is accessible.'
                  : 'Upload the downloaded .webp file to public/images/ in nexoraratul/gtadropimg and wait for GitHub Pages to finish deploying.'}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
