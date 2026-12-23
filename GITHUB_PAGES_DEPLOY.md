# GitHub Pages Deployment Guide

GitHub Pages hosts **static HTML, CSS, and JavaScript files only** — it cannot run PHP, Node.js servers, or keep secret upload tokens hidden from visitors.

## 1. Enable GitHub Pages via Actions
1. Push this repository to GitHub (branch `main`).
2. Open **Settings → Pages**.
3. Under **Build and deployment → Source**, choose **GitHub Actions**.
4. The workflow in `.github/workflows/deploy.yml` builds `dist/` (with relative `./` asset paths) and publishes automatically on every push to `main`.

## 2. How image optimization & URLs work on GitHub Pages
- **Static mode (default, no backend needed):**
  - Pick or drop any **JPG, PNG, or WebP** image in the Post Admin editor.
  - The browser automatically resizes it to **max 1280px wide** and converts it to **WebP** (`0.85` quality).
  - Click **Download WebP**, save it into `public/images/` (or upload it to your image host), push, and paste its public URL (e.g. `https://<username>.github.io/<repo>/images/my-cover.webp`) into **Post Image URL** — then click **Copy URL** anytime.
- **Optional external upload backend (for real server-verified auth & auto-upload):**
  - Deploy a separate HTTPS backend exposing `GET /api/auth/me`, `POST /api/auth/login`, `POST /api/auth/change-password` (accepting `{ currentPassword, newPassword }` and returning `{ ok: true, token? }`, using HTTP `401` with `{ code: "INVALID_CURRENT_PASSWORD" }` if the current password is wrong), `POST /api/auth/logout`, and `POST /api/upload` (returning `{ url }`).
  - Set `VITE_API_BASE_URL` as a GitHub Repository **Variable** (never put secret tokens in `VITE_*` variables).
  - Alternatively, connect **Firebase Authentication + Storage/Firestore**, which works natively from GitHub Pages with real admin login, password changes, and persistent cloud image URLs.

## Safety note
Never commit API tokens, passwords, or PHP scripts containing secrets into a public GitHub Pages repository—everything inside `dist/` is visible to every visitor.
