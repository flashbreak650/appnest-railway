import { router, json, error, requireAuth, db, storage } from '@appdeploy/sdk';
import { secrets } from '@appdeploy/sdk';

type AppRecord = {
  name: string; description: string; category: string; version: string; size: string;
  iconUrl: string; screenshots: string[]; iconPath?: string; screenshotPaths?: string[];
  developer: string; ownerId: string; ownerName: string; createdAt: string;
  status: 'public'; apkPath?: string; fileName?: string; fileSize?: number; downloadUrl?: string;
};
type ReviewRecord = {
  appId: string; userId: string; userName: string; rating: number;
  comment: string; createdAt: string;
};
function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}
function safeUrl(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const u = new URL(value.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : '';
  } catch { return ''; }
}
function validUploadId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function safeSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
}
async function withMediaUrls(app: AppRecord, id: string) {
  const paths = [app.iconPath, ...(app.screenshotPaths || [])].filter((p): p is string => !!p);
  const urls = paths.length ? await storage.url(paths) : [];
  let cursor = 0;
  const iconUrl = app.iconPath ? urls[cursor++]?.url || '' : safeUrl(app.iconUrl);
  const screenshots = app.screenshotPaths?.length
    ? app.screenshotPaths.map(() => urls[cursor++]?.url || '').filter(Boolean)
    : (app.screenshots || []);
  const { apkPath, iconPath, screenshotPaths, ...publicApp } = app;
  return { ...publicApp, id, iconUrl, screenshots };
}

export const handler = router({
  'GET /api/apps': [async () => {
    const result = await db.list<AppRecord>('apps', { limit: 100 });
    const items = result.items.filter(item => item.status === 'public')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const apps = await Promise.all(items.map((app: any) => withMediaUrls(app, app.id)));
    return json({ apps });
  }],
  'GET /api/apps/:id': [async ({ params }) => {
    const [app] = await db.get<AppRecord>('apps', [params.id]);
    if (!app || app.status !== 'public') return error('App not found', 404);
    return json({ app: await withMediaUrls(app, params.id) });
  }],
  'POST /api/apps/upload-image': [requireAuth(), async ({ body, user }) => {
    const input = (body || {}) as Record<string, unknown>;
    const uploadId = input.uploadId;
    const kind = input.kind === 'icon' ? 'icon' : input.kind === 'screenshot' ? 'screenshot' : '';
    const content = input.content;
    const contentType = cleanText(input.contentType, 40);
    if (!validUploadId(uploadId) || !kind ||
      !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(contentType) ||
      typeof content !== 'string' || content.length < 16 || content.length > 5600000 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(content)) {
      return error('ছবির ফাইলটি সঠিক নয় অথবা ৪ MB-এর বেশি।', 400);
    }
    const path = 'app-media/' + safeSegment(user!.userId) + '/' + uploadId + '-' + kind + '.' +
      (contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : contentType === 'image/gif' ? 'gif' : 'jpg');
    const [ok] = await storage.write([{ path, content, contentType }]);
    if (!ok) return error('ছবি সংরক্ষণ করা যায়নি।', 500);
    return json({ path });
  }],
  'POST /api/apps/upload-chunk': [requireAuth(), async ({ body, user }) => {
    const input = (body || {}) as Record<string, unknown>;
    const uploadId = input.uploadId;
    const index = Number(input.index), totalChunks = Number(input.totalChunks);
    const content = input.content;
    if (!validUploadId(uploadId) || !Number.isInteger(index) || !Number.isInteger(totalChunks) ||
      totalChunks < 1 || totalChunks > 220 || index < 0 || index >= totalChunks ||
      typeof content !== 'string' || content.length > 530000 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(content)) return error('Invalid APK upload chunk.', 400);
    const path = 'apk-parts/' + safeSegment(user!.userId) + '/' + uploadId + '/' + String(index).padStart(4, '0') + '.part';
    const [ok] = await storage.write([{ path, content, contentType: 'text/plain' }]);
    if (!ok) return error('Could not store APK chunk.', 500);
    return json({ received: index + 1, total: totalChunks });
  }],
  'POST /api/apps/finalize-upload': [requireAuth(), async ({ body, user }) => {
    const input = (body || {}) as Record<string, unknown>;
    const uploadId = input.uploadId;
    const totalChunks = Number(input.totalChunks), fileSize = Number(input.fileSize);
    const fileName = cleanText(input.fileName, 180);
    const name = cleanText(input.name, 70), description = cleanText(input.description, 500);
    if (!validUploadId(uploadId) || !Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > 220 ||
      !Number.isInteger(fileSize) || fileSize < 1 || fileSize > 80 * 1024 * 1024 ||
      !fileName.toLowerCase().endsWith('.apk') || !name || !description) return error('অ্যাপের তথ্য বা APK ফাইল সঠিক নয়।', 400);
    const base = 'apk-parts/' + safeSegment(user!.userId) + '/' + uploadId + '/';
    const paths = Array.from({ length: totalChunks }, (_, i) => base + String(i).padStart(4, '0') + '.part');
    const chunks = await storage.read(paths);
    if (chunks.length !== totalChunks || chunks.some(c => typeof c.content !== 'string')) return error('APK upload অসম্পূর্ণ। আবার চেষ্টা করো।', 400);
    const content = chunks.map(c => c.content || '').join('');
    if (content.length !== Math.ceil(fileSize / 3) * 4) return error('APK ফাইলের ডেটা অসম্পূর্ণ।', 400);
    const apkPath = 'apks/' + safeSegment(user!.userId) + '/' + uploadId + '.apk';
    const [stored] = await storage.write([{ path: apkPath, content, contentType: 'application/vnd.android.package-archive' }]);
    if (!stored) return error('APK ফাইল সংরক্ষণ করা যায়নি।', 500);
    const iconPath = cleanText(input.iconPath, 240);
    const rawScreenshotPaths = Array.isArray(input.screenshotPaths) ? input.screenshotPaths : [];
    const ownedPrefix = 'app-media/' + safeSegment(user!.userId) + '/';
    const validIconPath = iconPath.startsWith(ownedPrefix) ? iconPath : '';
    const screenshotPaths = rawScreenshotPaths.slice(0, 8).filter((p): p is string => typeof p === 'string' && p.startsWith(ownedPrefix)).map(p => p.slice(0, 240));
    const record: AppRecord = {
      name, description, category: cleanText(input.category, 40) || 'Tools',
      version: cleanText(input.version, 24) || '1.0.0',
      size: (fileSize / 1024 / 1024).toFixed(1) + ' MB',
      iconUrl: '', screenshots: [], iconPath: validIconPath, screenshotPaths,
      developer: cleanText(input.developer, 60) || user!.name || 'Independent creator',
      ownerId: user!.userId, ownerName: user!.name || user!.email || 'Creator',
      createdAt: new Date().toISOString(), status: 'public', apkPath, fileName, fileSize
    };
    const [id] = await db.add('apps', [record as unknown as Record<string, unknown>]);
    if (!id) return error('APK আপলোড হয়েছে, কিন্তু অ্যাপ পাবলিশ করা যায়নি।', 500);
    await storage.delete(paths);
    return json({ app: await withMediaUrls(record, id) }, 201);
  }],
  'GET /api/apps/:id/download-url': [async ({ params }) => {
    const [app] = await db.get<AppRecord>('apps', [params.id]);
    if (!app || app.status !== 'public') return error('App not found', 404);
    if (app.apkPath) {
      const [signed] = await storage.url([app.apkPath]);
      if (!signed?.url) return error('Could not create download link.', 500);
      return json({ url: signed.url, fileName: app.fileName });
    }
    if (app.downloadUrl && safeUrl(app.downloadUrl)) return json({ url: app.downloadUrl });
    return error('APK file is not available for this app.', 404);
  }],
  'GET /api/apps/:id/reviews': [async ({ params }) => {
    const [app] = await db.get<AppRecord>('apps', [params.id]);
    if (!app || app.status !== 'public') return error('App not found', 404);
    const result = await db.list<ReviewRecord>('reviews', { limit: 100 });
    const reviews = result.items.filter(r => r.appId === params.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return json({ reviews });
  }],
  'POST /api/apps/:id/reviews': [requireAuth(), async ({ params, body, user }) => {
    const [app] = await db.get<AppRecord>('apps', [params.id]);
    if (!app || app.status !== 'public') return error('App not found', 404);
    const input = (body || {}) as Record<string, unknown>;
    const comment = cleanText(input.comment, 800), rating = Number(input.rating);
    if (!comment || !Number.isInteger(rating) || rating < 1 || rating > 5) return error('A comment and rating from 1 to 5 are required.', 400);
    const record: ReviewRecord = {
      appId: params.id, userId: user!.userId, userName: user!.name || user!.email || 'Community member',
      rating, comment, createdAt: new Date().toISOString()
    };
    const [id] = await db.add('reviews', [record as unknown as Record<string, unknown>]);
    if (!id) return error('Could not save review.', 500);
    return json({ review: { ...record, id } }, 201);
  }],

  'GET /api/admin/overview': [requireAuth(), async ({ user }) => {
    let adminEmail = '';
    try { adminEmail = (await secrets.readSecret('APPNEST_ADMIN_EMAIL')).trim().toLowerCase(); } catch { return error('Admin configuration is missing.', 503); }
    if (!adminEmail || (user!.email || '').trim().toLowerCase() !== adminEmail) return error('Admin access denied.', 403);
    const [appsResult, reviewsResult] = await Promise.all([
      db.list<AppRecord>('apps', { limit: 100 }),
      db.list<ReviewRecord>('reviews', { limit: 100 })
    ]);
    return json({
      apps: appsResult.items.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      reviews: reviewsResult.items.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      stats: {
        totalApps: appsResult.items.length,
        publishedApps: appsResult.items.filter(a => a.status === 'public').length,
        hiddenApps: appsResult.items.filter(a => a.status !== 'public').length,
        totalReviews: reviewsResult.items.length
      }
    });
  }],
  'PUT /api/admin/apps/:id': [requireAuth(), async ({ user, params, body }) => {
    let adminEmail = '';
    try { adminEmail = (await secrets.readSecret('APPNEST_ADMIN_EMAIL')).trim().toLowerCase(); } catch { return error('Admin configuration is missing.', 503); }
    if (!adminEmail || (user!.email || '').trim().toLowerCase() !== adminEmail) return error('Admin access denied.', 403);
    const [current] = await db.get<AppRecord>('apps', [params.id]);
    if (!current) return error('App not found.', 404);
    const input = (body || {}) as Record<string, unknown>;
    const status = input.status === 'hidden' ? 'hidden' : input.status === 'public' ? 'public' : current.status;
    const record = {
      ...current,
      name: cleanText(input.name, 70) || current.name,
      description: cleanText(input.description, 500) || current.description,
      category: cleanText(input.category, 40) || current.category,
      version: cleanText(input.version, 24) || current.version,
      developer: cleanText(input.developer, 60) || current.developer,
      status
    };
    const [ok] = await db.update('apps', [{ id: params.id, record: record as unknown as Record<string, unknown> }]);
    if (!ok) return error('Could not update app.', 500);
    return json({ app: { ...record, id: params.id } });
  }],
  'DELETE /api/admin/apps/:id': [requireAuth(), async ({ user, params }) => {
    let adminEmail = '';
    try { adminEmail = (await secrets.readSecret('APPNEST_ADMIN_EMAIL')).trim().toLowerCase(); } catch { return error('Admin configuration is missing.', 503); }
    if (!adminEmail || (user!.email || '').trim().toLowerCase() !== adminEmail) return error('Admin access denied.', 403);
    const [app] = await db.get<AppRecord>('apps', [params.id]);
    if (!app) return error('App not found.', 404);
    const [ok] = await db.delete('apps', [params.id]);
    if (!ok) return error('Could not delete app.', 500);
    const paths = [app.apkPath, app.iconPath, ...(app.screenshotPaths || [])].filter((p): p is string => !!p);
    if (paths.length) await storage.delete(paths);
    return json({ deleted: true });
  }],
  'DELETE /api/admin/reviews/:id': [requireAuth(), async ({ user, params }) => {
    let adminEmail = '';
    try { adminEmail = (await secrets.readSecret('APPNEST_ADMIN_EMAIL')).trim().toLowerCase(); } catch { return error('Admin configuration is missing.', 503); }
    if (!adminEmail || (user!.email || '').trim().toLowerCase() !== adminEmail) return error('Admin access denied.', 403);
    const [ok] = await db.delete('reviews', [params.id]);
    if (!ok) return error('Review not found.', 404);
    return json({ deleted: true });
  }],

  'GET /api/mine': [requireAuth(), async ({ user }) => {
    const result = await db.list<AppRecord>('apps', { limit: 100 });
    const items = result.items.filter(a => a.ownerId === user!.userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const apps = await Promise.all(items.map((app: any) => withMediaUrls(app, app.id)));
    return json({ apps });
  }]
});