import { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  LogOut,
  Save,
  Trash2,
  Check,
  AlertCircle,
  Loader2,
  FileText,
  KeyRound,
  Lock,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { ImageUploader } from './components/ImageUploader';
import { buildApiUrl, HAS_REMOTE_API } from './lib/config';
import { hasLocalPassword } from './lib/localAuth';
import type { AuthStatusResponse, PostRecord } from './types';

const LOCAL_POSTS_KEY = 'post_admin_static_posts_v1';

const DEFAULT_POSTS: PostRecord[] = [
  {
    id: 'post-1',
    title: 'Optimizing Cover Images for GitHub Pages',
    slug: 'optimizing-cover-images-github-pages',
    status: 'Published',
    excerpt: 'Convert JPG, PNG, and WebP photos to max 1280px WebP in the browser before publishing.',
    imageUrl: '',
    body: 'GitHub Pages serves static files directly from your repository. Drop any JPG, PNG, or WebP cover image above to resize it to 1280px wide, convert it to WebP, download it into public/images/, and keep its public URL ready to copy.',
    updatedAt: '2026-12-20T14:30:00.000Z',
  },
  {
    id: 'post-2',
    title: 'Design Notes: Editorial Grid Spacing',
    slug: 'design-notes-editorial-grid-spacing',
    status: 'Draft',
    excerpt: 'Practical rules for keeping headlines legible and media frames aligned across desktop and mobile.',
    imageUrl: '',
    body: 'Maintain generous margins around feature images and avoid scaling photographs wider than their natural resolution. When converting assets to WebP, a quality factor around 0.85 balances crispness with compact payloads.',
    updatedAt: '2026-12-22T09:15:00.000Z',
  },
];

function readLocalPosts(): PostRecord[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_POSTS_KEY);
    if (!raw) return DEFAULT_POSTS;
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as PostRecord[]) : DEFAULT_POSTS;
  } catch {
    return DEFAULT_POSTS;
  }
}

function writeLocalPosts(items: PostRecord[]): void {
  try {
    window.localStorage.setItem(LOCAL_POSTS_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function slugifyTitle(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
}

function isValidImageUrlOrEmpty(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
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

interface EditorDraft {
  id: string | null;
  title: string;
  slug: string;
  status: 'Draft' | 'Published';
  excerpt: string;
  imageUrl: string;
  body: string;
}

function emptyDraft(): EditorDraft {
  return {
    id: null,
    title: '',
    slug: '',
    status: 'Draft',
    excerpt: '',
    imageUrl: '',
    body: '',
  };
}

function postToDraft(post: PostRecord): EditorDraft {
  return {
    id: post.id,
    title: post.title,
    slug: post.slug,
    status: post.status,
    excerpt: post.excerpt,
    imageUrl: post.imageUrl,
    body: post.body,
  };
}

export default function App() {
  const [initializing, setInitializing] = useState(HAS_REMOTE_API);
  const [setupRequired, setSetupRequired] = useState(false);
  // Remote auth token lives strictly in React memory (never persisted to localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);

  const [posts, setPosts] = useState<PostRecord[]>(() => (HAS_REMOTE_API ? [] : readLocalPosts()));
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [draft, setDraft] = useState<EditorDraft>(() => {
    if (HAS_REMOTE_API) return emptyDraft();
    const initial = readLocalPosts();
    return initial.length > 0 ? postToDraft(initial[0]) : emptyDraft();
  });
  const [slugTouched, setSlugTouched] = useState(() => !HAS_REMOTE_API && readLocalPosts().length > 0);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [localPasswordConfigured, setLocalPasswordConfigured] = useState(() =>
    HAS_REMOTE_API ? false : hasLocalPassword()
  );
  const [localLocked, setLocalLocked] = useState(() =>
    HAS_REMOTE_API ? false : hasLocalPassword()
  );
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(
    null
  );

  const checkRemoteAuthStatus = useCallback(async () => {
    if (!HAS_REMOTE_API) {
      setInitializing(false);
      return;
    }
    try {
      const response = await fetch(buildApiUrl('/api/auth/me'));
      const data = (await response.json()) as AuthStatusResponse;
      setSetupRequired(Boolean(data.setupRequired));
    } catch {
      setSetupRequired(false);
    } finally {
      setInitializing(false);
    }
  }, []);

  useEffect(() => {
    void checkRemoteAuthStatus();
  }, [checkRemoteAuthStatus]);

  const handleUnauthorized = useCallback(() => {
    if (!HAS_REMOTE_API) return;
    setAuthToken(null);
    setPosts([]);
    setDraft(emptyDraft());
    setFeedback(null);
    void checkRemoteAuthStatus();
  }, [checkRemoteAuthStatus]);

  const loadRemotePosts = useCallback(
    async (token: string) => {
      setLoadingPosts(true);
      try {
        const response = await fetch(buildApiUrl('/api/posts'), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (response.status === 401) {
          handleUnauthorized();
          return;
        }
        const payload = (await response.json()) as { posts?: PostRecord[] };
        const list = Array.isArray(payload.posts) ? payload.posts : [];
        setPosts(list);
        if (list.length > 0) {
          setDraft(postToDraft(list[0]));
          setSlugTouched(true);
        } else {
          setDraft(emptyDraft());
          setSlugTouched(false);
        }
      } catch {
        setFeedback({ kind: 'error', message: 'Failed to load posts from the server.' });
      } finally {
        setLoadingPosts(false);
      }
    },
    [handleUnauthorized]
  );

  useEffect(() => {
    if (!feedback || feedback.kind !== 'success') return;
    const timer = window.setTimeout(() => setFeedback(null), 2500);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  function handleAuthenticated(token: string) {
    if (!HAS_REMOTE_API) {
      setLocalLocked(false);
      return;
    }
    setAuthToken(token);
    setSetupRequired(false);
    void loadRemotePosts(token);
  }

  async function handleSignOut() {
    if (HAS_REMOTE_API && authToken) {
      await fetch(buildApiUrl('/api/auth/logout'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => undefined);
    }
    handleUnauthorized();
  }

  function handleSelectPost(post: PostRecord) {
    setDraft(postToDraft(post));
    setSlugTouched(true);
    setFeedback(null);
  }

  function handleNewPost() {
    setDraft(emptyDraft());
    setSlugTouched(false);
    setFeedback(null);
  }

  async function handleSavePost() {
    setFeedback(null);

    if (!draft.title.trim()) {
      setFeedback({ kind: 'error', message: 'Post title is required.' });
      return;
    }

    if (!isValidImageUrlOrEmpty(draft.imageUrl)) {
      setFeedback({
        kind: 'error',
        message: 'Image URL must be an http://, https://, or relative ./ path.',
      });
      return;
    }

    if (!HAS_REMOTE_API) {
      const normalized: PostRecord = {
        id: draft.id ?? `post-${Date.now()}`,
        title: draft.title.trim(),
        slug: draft.slug.trim() || slugifyTitle(draft.title),
        status: draft.status,
        excerpt: draft.excerpt.trim(),
        imageUrl: draft.imageUrl.trim(),
        body: draft.body,
        updatedAt: new Date().toISOString(),
      };
      const exists = posts.some((p) => p.id === normalized.id);
      const next = exists
        ? posts.map((p) => (p.id === normalized.id ? normalized : p))
        : [normalized, ...posts];
      setPosts(next);
      writeLocalPosts(next);
      setDraft(postToDraft(normalized));
      setSlugTouched(true);
      setFeedback({ kind: 'success', message: 'Post saved to browser storage.' });
      return;
    }

    if (!authToken) return;
    setSaving(true);
    try {
      const isExisting = Boolean(draft.id);
      const url = buildApiUrl(isExisting ? `/api/posts/${draft.id}` : '/api/posts');
      const response = await fetch(url, {
        method: isExisting ? 'PUT' : 'POST',
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: draft.title.trim(),
          slug: draft.slug.trim() || slugifyTitle(draft.title),
          status: draft.status,
          excerpt: draft.excerpt.trim(),
          imageUrl: draft.imageUrl.trim(),
          body: draft.body,
        }),
      });

      if (response.status === 401) {
        handleUnauthorized();
        return;
      }

      const payload = (await response.json().catch(() => ({}))) as {
        post?: PostRecord;
        error?: string;
      };

      if (!response.ok || !payload.post) {
        setFeedback({ kind: 'error', message: payload.error ?? 'Could not save post.' });
        return;
      }

      const saved = payload.post;
      setPosts((prev) => {
        const exists = prev.some((p) => p.id === saved.id);
        if (exists) return prev.map((p) => (p.id === saved.id ? saved : p));
        return [saved, ...prev];
      });
      setDraft(postToDraft(saved));
      setSlugTouched(true);
      setFeedback({ kind: 'success', message: 'Post saved.' });
    } catch {
      setFeedback({ kind: 'error', message: 'Network error while saving post.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeletePost() {
    if (!draft.id) return;
    setFeedback(null);

    if (!HAS_REMOTE_API) {
      const remaining = posts.filter((p) => p.id !== draft.id);
      setPosts(remaining);
      writeLocalPosts(remaining);
      if (remaining.length > 0) {
        setDraft(postToDraft(remaining[0]));
        setSlugTouched(true);
      } else {
        setDraft(emptyDraft());
        setSlugTouched(false);
      }
      setFeedback({ kind: 'success', message: 'Post deleted.' });
      return;
    }

    if (!authToken) return;
    setDeleting(true);
    try {
      const response = await fetch(buildApiUrl(`/api/posts/${draft.id}`), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });

      if (response.status === 401) {
        handleUnauthorized();
        return;
      }

      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        setFeedback({ kind: 'error', message: payload.error ?? 'Could not delete post.' });
        return;
      }

      const remaining = posts.filter((p) => p.id !== draft.id);
      setPosts(remaining);
      if (remaining.length > 0) {
        setDraft(postToDraft(remaining[0]));
        setSlugTouched(true);
      } else {
        setDraft(emptyDraft());
        setSlugTouched(false);
      }
      setFeedback({ kind: 'success', message: 'Post deleted.' });
    } catch {
      setFeedback({ kind: 'error', message: 'Network error while deleting post.' });
    } finally {
      setDeleting(false);
    }
  }

  if (initializing) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600">
        <Loader2 className="w-5 h-5 animate-spin mr-2" aria-hidden="true" />
        <span className="text-sm">Loading admin panel...</span>
      </div>
    );
  }

  if (HAS_REMOTE_API && !authToken) {
    return <AuthScreen setupRequired={setupRequired} onAuthenticated={handleAuthenticated} />;
  }

  if (!HAS_REMOTE_API && localLocked) {
    return <AuthScreen setupRequired={false} onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 text-slate-900">
      {/* Sidebar */}
      <aside className="w-full lg:w-72 shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Post Admin
          </span>
          <button
            type="button"
            onClick={handleNewPost}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New Post</span>
          </button>
        </div>

        <nav aria-label="Posts" className="flex-1 overflow-y-auto px-3 py-3 space-y-1 max-h-64 lg:max-h-none">
          {loadingPosts ? (
            <div className="space-y-2 p-2">
              <div className="h-12 rounded-lg bg-slate-100 animate-pulse" />
              <div className="h-12 rounded-lg bg-slate-100 animate-pulse" />
            </div>
          ) : posts.length === 0 ? (
            <div className="px-3 py-6 text-center text-sm text-slate-500">
              <FileText className="w-5 h-5 mx-auto mb-2 text-slate-400" aria-hidden="true" />
              <p>No posts yet.</p>
            </div>
          ) : (
            posts.map((post) => {
              const active = draft.id === post.id;
              return (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => handleSelectPost(post)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors ${
                    active ? 'bg-slate-100 text-slate-900' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <p className="text-sm font-medium truncate">{post.title}</p>
                  <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 tabular-nums">
                    <span>{post.status}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatShortDate(post.updatedAt)}</span>
                  </div>
                </button>
              );
            })
          )}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-1.5">
          <button
            type="button"
            onClick={() => setPasswordModalOpen(true)}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
          >
            <KeyRound className="w-4 h-4" aria-hidden="true" />
            <span>
              {HAS_REMOTE_API || localPasswordConfigured ? 'Change Password' : 'Set Password'}
            </span>
          </button>

          {HAS_REMOTE_API ? (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          ) : localPasswordConfigured ? (
            <button
              type="button"
              onClick={() => setLocalLocked(true)}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
            >
              <Lock className="w-4 h-4" aria-hidden="true" />
              <span>Lock Panel</span>
            </button>
          ) : (
            <p className="px-2 py-1 text-xs text-slate-500 text-center">
              Static mode · Drafts saved in browser
            </p>
          )}
        </div>
      </aside>

      {/* Main Editor Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="px-6 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-8">
          <div className="flex items-center gap-2 min-w-0 text-sm">
            <span className="text-slate-500 whitespace-nowrap shrink-0">Posts</span>
            <span className="text-slate-300" aria-hidden="true">
              /
            </span>
            <span className="font-medium text-slate-900 truncate">
              {draft.title.trim() || 'New Post'}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {draft.id && (
              <button
                type="button"
                disabled={deleting || saving}
                onClick={() => void handleDeletePost()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-red-700 bg-white border border-slate-300 rounded-lg hover:bg-red-50 hover:border-red-200 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                <span>{deleting ? 'Deleting...' : 'Delete'}</span>
              </button>
            )}
            <button
              type="button"
              disabled={saving || deleting}
              onClick={() => void handleSavePost()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-slate-900 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{saving ? 'Saving...' : 'Save Post'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-6 py-8">
          <div className="max-w-3xl mx-auto">
            {feedback && (
              <div
                role={feedback.kind === 'error' ? 'alert' : 'status'}
                className={`mb-6 flex items-center gap-2.5 px-4 py-3 text-sm rounded-lg border ${
                  feedback.kind === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-red-50 text-red-700 border-red-200'
                }`}
              >
                {feedback.kind === 'success' ? (
                  <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>{feedback.message}</span>
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {/* Post Title, Slug, Status */}
              <section className="p-6 space-y-5">
                <div>
                  <label
                    htmlFor="post-title"
                    className="block text-sm font-medium text-slate-900 mb-1.5"
                  >
                    Title
                  </label>
                  <input
                    id="post-title"
                    type="text"
                    value={draft.title}
                    onChange={(e) => {
                      const nextTitle = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        title: nextTitle,
                        slug: slugTouched ? prev.slug : slugifyTitle(nextTitle),
                      }));
                    }}
                    placeholder="Enter post title"
                    className="w-full px-3.5 py-2.5 text-base font-medium text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-colors"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="post-slug"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Slug
                    </label>
                    <input
                      id="post-slug"
                      type="text"
                      value={draft.slug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setDraft((prev) => ({ ...prev, slug: e.target.value }));
                      }}
                      placeholder="post-url-slug"
                      className="w-full px-3.5 py-2.5 text-sm font-mono text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-colors"
                    />
                  </div>

                  <div>
                    <span className="block text-sm font-medium text-slate-700 mb-1.5">
                      Status
                    </span>
                    <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg border border-slate-200">
                      {(['Draft', 'Published'] as const).map((option) => (
                        <button
                          key={option}
                          type="button"
                          onClick={() => setDraft((prev) => ({ ...prev, status: option }))}
                          className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            draft.status === option
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </section>

              {/* Cover Image Optimizer / Uploader */}
              <section className="p-6">
                <ImageUploader
                  imageUrl={draft.imageUrl}
                  authToken={authToken}
                  onImageUrlChange={(url) => setDraft((prev) => ({ ...prev, imageUrl: url }))}
                  onUnauthorized={handleUnauthorized}
                />
              </section>

              {/* Excerpt & Body */}
              <section className="p-6 space-y-5">
                <div>
                  <label
                    htmlFor="post-excerpt"
                    className="block text-sm font-medium text-slate-900 mb-1.5"
                  >
                    Excerpt
                  </label>
                  <textarea
                    id="post-excerpt"
                    rows={2}
                    value={draft.excerpt}
                    onChange={(e) => setDraft((prev) => ({ ...prev, excerpt: e.target.value }))}
                    placeholder="Short summary for previews and social cards"
                    className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-colors resize-y"
                  />
                </div>

                <div>
                  <label
                    htmlFor="post-body"
                    className="block text-sm font-medium text-slate-900 mb-1.5"
                  >
                    Content
                  </label>
                  <textarea
                    id="post-body"
                    rows={8}
                    value={draft.body}
                    onChange={(e) => setDraft((prev) => ({ ...prev, body: e.target.value }))}
                    placeholder="Write post content..."
                    className="w-full px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-colors resize-y"
                  />
                </div>
              </section>
            </div>
          </div>
        </main>
      </div>

      <ChangePasswordModal
        open={passwordModalOpen}
        authToken={authToken}
        hasExistingLocalPassword={localPasswordConfigured}
        onClose={() => setPasswordModalOpen(false)}
        onLocalPasswordSaved={() => setLocalPasswordConfigured(true)}
        onTokenRotated={(nextToken) => setAuthToken(nextToken)}
        onUnauthorized={handleUnauthorized}
      />
    </div>
  );
}
