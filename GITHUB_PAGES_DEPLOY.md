# GitHub Pages Deployment Guide (`nexoraratul/gtadropimg`)

Live site: `https://nexoraratul.github.io/gtadropimg/`

GitHub Pages serves **static files only** — there is no Node.js server, no Vercel Blob, and no `/api/upload` endpoint on GitHub Pages.

## Why images previously showed without a link
Earlier builds ran in static mode without a server backend, so the preview only used a temporary in-memory `blob:` URL (which cannot be embedded on other websites).

## How embeddable image links now work
1. Open your admin panel at `https://nexoraratul.github.io/gtadropimg/`.
2. Choose or drop any **JPG, PNG, or WebP** image.
3. The browser resizes it to **max 1280px wide**, converts it to **WebP**, gives it a unique filename (e.g. `banner-4f8a21c9.webp`), and **immediately fills the read-only Direct Embed URL box**:
   ```text
   https://nexoraratul.github.io/gtadropimg/images/banner-4f8a21c9.webp
   ```
   It also generates ready-to-copy **HTML `<img>`** and **Markdown** embed codes.
4. Click **1. Download WebP**, then click **2. Upload to GitHub (`public/images/`)** to commit the file into `public/images/` on `main`.
5. Wait ~1 minute for `.github/workflows/deploy.yml` to publish — now `https://nexoraratul.github.io/gtadropimg/images/banner-4f8a21c9.webp` works permanently and can be embedded directly on your site or any other website.

## Optional: connect a real server backend later
If you later deploy a separate HTTPS upload API (e.g. with Vercel Blob), set `VITE_API_BASE_URL` as a GitHub Repository **Variable**. Never put `BLOB_READ_WRITE_TOKEN` or any secret token in `VITE_*` variables or frontend code.
