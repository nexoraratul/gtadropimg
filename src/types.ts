export interface PostRecord {
  id: string;
  title: string;
  slug: string;
  status: 'Draft' | 'Published';
  excerpt: string;
  imageUrl: string;
  body: string;
  updatedAt: string;
}

export interface AuthStatusResponse {
  authenticated: boolean;
  setupRequired: boolean;
  envPasswordConfigured: boolean;
  storageConfigured: boolean;
  adminEmail: string | null;
}

export interface UploadResponse {
  url: string;
  pathname: string;
  contentType: string;
  size: number;
}

export interface PreparedImage {
  blob: Blob;
  fileName: string;
  originalName: string;
  originalSize: number;
  optimizedSize: number;
  originalWidth: number;
  originalHeight: number;
  width: number;
  height: number;
}
