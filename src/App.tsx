import { useEffect, useMemo, useState } from 'react';
import { api, auth } from '@appdeploy/client';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpRight,
  BadgeCheck,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  Gamepad2,
  Globe2,
  ImagePlus,
  LayoutGrid,
  Link2,
  LoaderCircle,
  LogIn,
  Menu,
  MessageSquare,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Star,
  UploadCloud,
  UserRound,
  X,
  Zap,
} from 'lucide-react';

type AppItem = {
  id: string;
  name: string;
  description: string;
  category: string;
  version: string;
  size: string;
  iconUrl: string;
  screenshots: string[];
  downloadUrl?: string;
  apkPath?: string;
  fileName?: string;
  fileSize?: number;
  developer: string;
  ownerId: string;
  createdAt: string;
  status: string;
};
type Review = {
  id: string;
  appId: string;
  userName: string;
  rating: number;
  comment: string;
  createdAt: string;
};
const categories = [
  'All apps',
  'Games',
  'Social',
  'Tools',
  'Photo & Video',
  'Education',
  'Productivity',
  'Entertainment',
];
const CHUNK_SIZE = 384 * 1024;
const MAX_APK_SIZE = 80 * 1024 * 1024;
const MAX_IMAGE_SIZE = 4 * 1024 * 1024;
const MAX_SCREENSHOTS = 8;

function App() {
  const [apps, setApps] = useState<AppItem[]>([]);
  const [selected, setSelected] = useState<AppItem | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [user, setUser] = useState<any>(null);
  const [view, setView] = useState<'home' | 'publish' | 'mine' | 'admin'>('home');
  const [adminData, setAdminData] = useState<any>(null);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState('');
  const [category, setCategory] = useState('All apps');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [apkFile, setApkFile] = useState<File | null>(null);
  const [iconFile, setIconFile] = useState<File | null>(null);
  const [screenshotFiles, setScreenshotFiles] = useState<File[]>([]);
  const [notice, setNotice] = useState('');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [form, setForm] = useState({
    name: '',
    description: '',
    category: 'Games',
    version: '1.0.0',
    size: '',
    iconUrl: '',
    screenshots: '',
    downloadUrl: '',
    developer: '',
  });
  const [reviewText, setReviewText] = useState('');
  const [rating, setRating] = useState(5);

  async function loadAdmin() {
    setAdminLoading(true);
    setAdminError('');
    try {
      const { data } = await api.get('/api/admin/overview');
      setAdminData(data);
      setView('admin');
      setSelected(null);
      window.location.hash = '/admin';
    } catch (e: any) {
      setAdminError(e?.response?.data?.error || 'Admin access পাওয়া যায়নি।');
      setNotice(e?.response?.data?.error || 'Admin access পাওয়া যায়নি।');
    } finally { setAdminLoading(false); }
  }

  async function adminUpdate(app: any, status?: string) {
    const nextStatus = status || (app.status === 'public' ? 'hidden' : 'public');
    try {
      const { data } = await api.put('/api/admin/apps/' + app.id, { ...app, status: nextStatus });
      setAdminData((old: any) => ({ ...old, apps: old.apps.map((a: any) => a.id === app.id ? data.app : a) }));
      setNotice('অ্যাপের পরিবর্তন সংরক্ষণ হয়েছে।');
    } catch (e: any) { setNotice(e?.response?.data?.error || 'পরিবর্তন করা যায়নি।'); }
  }

  async function adminDeleteApp(id: string) {
    if (!window.confirm('এই অ্যাপটি এবং তার আপলোড করা ফাইল মুছে ফেলবে?')) return;
    try {
      await api.delete('/api/admin/apps/' + id);
      setAdminData((old: any) => ({ ...old, apps: old.apps.filter((a: any) => a.id !== id), reviews: old.reviews.filter((r: any) => r.appId !== id) }));
      setApps(old => old.filter(a => a.id !== id));
      setNotice('অ্যাপ মুছে ফেলা হয়েছে।');
    } catch (e: any) { setNotice(e?.response?.data?.error || 'অ্যাপ মুছতে পারিনি।'); }
  }

  async function adminDeleteReview(id: string) {
    if (!window.confirm('এই রিভিউটি মুছে ফেলবে?')) return;
    try {
      await api.delete('/api/admin/reviews/' + id);
      setAdminData((old: any) => ({ ...old, reviews: old.reviews.filter((r: any) => r.id !== id) }));
      setNotice('রিভিউ মুছে ফেলা হয়েছে।');
    } catch (e: any) { setNotice(e?.response?.data?.error || 'রিভিউ মুছতে পারিনি।'); }
  }

  async function loadApps() {
    try {
      const { data } = await api.get('/api/apps');
      setApps(data.apps || []);
    } catch {
      setNotice('অ্যাপ লোড করা যায়নি। আবার চেষ্টা করো।');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    auth
      .getUser()
      .then(u => {
        if (active) setUser(u);
      })
      .catch(() => {});
    loadApps();
    return () => {
      active = false;
    };
  }, []);

  async function openApp(app: AppItem) {
    setSelected(app);
    setView('home');
    window.location.hash = '/app/' + app.id;
    try {
      const { data } = await api.get('/api/apps/' + app.id + '/reviews');
      setReviews(data.reviews || []);
    } catch {
      setReviews([]);
    }
  }

  useEffect(() => {
    const readHash = async () => {
      const hash = window.location.hash;
      if (hash === '#/admin') { setSelected(null); await loadAdmin(); return; }
      const match = hash.match(/^#\/app\/([^/]+)/);
      if (match) {
        try {
          const { data } = await api.get('/api/apps/' + match[1]);
          if (data.app) {
            setSelected(data.app);
            const r = await api.get('/api/apps/' + match[1] + '/reviews');
            setReviews(r.data.reviews || []);
          }
        } catch {
          setNotice('এই অ্যাপটি পাওয়া যায়নি।');
        }
      } else { setSelected(null); setView('home'); }
    };
    readHash();
    window.addEventListener('hashchange', readHash);
    return () => window.removeEventListener('hashchange', readHash);
  }, []);

  const visibleApps = useMemo(
    () =>
      apps.filter(
        a =>
          (category === 'All apps' || a.category === category) &&
          (a.name + ' ' + a.description + ' ' + a.developer)
            .toLowerCase()
            .includes(search.toLowerCase())
      ),
    [apps, category, search]
  );

  const mine = apps.filter(a => a.ownerId === user?.userId);

  async function signIn() {
    try {
      await auth.signInWithRedirect();
    } catch (e: any) {
      setNotice(e?.message || 'Sign in করা যায়নি। আবার চেষ্টা করো।');
    }
  }

  function chooseFile(file: File | null) {
    if (!file) { setApkFile(null); return; }
    if (!file.name.toLowerCase().endsWith('.apk')) {
      setNotice('শুধু .apk ফাইল আপলোড করা যাবে।');
      return;
    }
    if (file.size > MAX_APK_SIZE) {
      setNotice('APK ফাইল সর্বোচ্চ ৮০ MB হতে পারবে।');
      return;
    }
    setApkFile(file);
  }

  function bytesToBase64(buffer: ArrayBuffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }

  async function uploadImage(file: File, kind: 'icon' | 'screenshot', uploadId: string) {
    if (file.size > MAX_IMAGE_SIZE) throw new Error(`${file.name}: ছবির সাইজ ৪ MB-এর বেশি।`);
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowed.includes(file.type)) throw new Error(`${file.name}: PNG, JPG বা WEBP ছবি দিতে হবে।`);
    const content = bytesToBase64(await file.arrayBuffer());
    const { data } = await api.post('/api/apps/upload-image', { uploadId, kind, contentType: file.type, content });
    return data.path as string;
  }

  async function publish(e: React.FormEvent) {
    e.preventDefault();
    if (!user) { await signIn(); return; }
    if (!form.name.trim() || !form.description.trim() || !apkFile) {
      setNotice('অ্যাপের নাম, বিবরণ এবং APK ফাইল দিতে হবে।');
      return;
    }
    if (!window.crypto?.randomUUID) {
      setNotice('এই ব্রাউজারে নিরাপদ আপলোড সাপোর্ট নেই। Chrome দিয়ে চেষ্টা করো।');
      return;
    }
    const uploadId = window.crypto.randomUUID();
    const totalChunks = Math.ceil(apkFile.size / CHUNK_SIZE);
    try {
      setBusy(true);
      setProgress(0);
      let iconPath = '';
      const screenshotPaths: string[] = [];
      if (iconFile) iconPath = await uploadImage(iconFile, 'icon', uploadId);
      for (const image of screenshotFiles.slice(0, MAX_SCREENSHOTS)) {
        screenshotPaths.push(await uploadImage(image, 'screenshot', uploadId));
      }
      for (let i = 0; i < totalChunks; i++) {
        const chunk = apkFile.slice(i * CHUNK_SIZE, Math.min((i + 1) * CHUNK_SIZE, apkFile.size));
        const base64 = bytesToBase64(await chunk.arrayBuffer());
        await api.post('/api/apps/upload-chunk', { uploadId, index: i, totalChunks, content: base64 });
        setProgress(Math.round(((i + 1) / totalChunks) * 90));
      }
      const { data } = await api.post('/api/apps/finalize-upload', {
        uploadId, totalChunks, fileName: apkFile.name, fileSize: apkFile.size,
        name: form.name, description: form.description, category: form.category,
        version: form.version, iconPath, screenshotPaths,
        developer: form.developer,
      });
      setProgress(100);
      setApps(old => [data.app, ...old]);
      setSelected(data.app);
      setView('home');
      window.location.hash = '/app/' + data.app.id;
      setForm({ name: '', description: '', category: 'Games', version: '1.0.0', size: '', iconUrl: '', screenshots: '', downloadUrl: '', developer: '' });
      setApkFile(null);
      setIconFile(null);
      setScreenshotFiles([]);
      setNotice('APK, লোগো ও স্ক্রিনশট আপলোড হয়ে পাবলিশ হয়েছে! এখন শেয়ার লিংক পাঠাতে পারো।');
    } catch (e: any) {
      setNotice(e?.response?.data?.error || e?.message || 'APK আপলোড করা যায়নি। আবার চেষ্টা করো।');
    } finally {
      setBusy(false);
      setTimeout(() => setProgress(0), 1800);
    }
  }

  async function downloadApp(app: AppItem) {
    try {
      const { data } = await api.get('/api/apps/' + app.id + '/download-url');
      if (data.url) window.location.assign(data.url);
      else setNotice('ডাউনলোড লিংক পাওয়া যায়নি।');
    } catch (e: any) {
      setNotice(e?.response?.data?.error || 'ডাউনলোড লিংক তৈরি করা যায়নি।');
    }
  }

  function formatSize(n: number) {
    return n >= 1024 * 1024 ? (n / 1024 / 1024).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB';
  }

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    if (!user) {
      await signIn();
      return;
    }
    if (!reviewText.trim()) return;
    try {
      setBusy(true);
      const { data } = await api.post('/api/apps/' + selected.id + '/reviews', {
        rating,
        comment: reviewText,
      });
      setReviews(old => [data.review, ...old]);
      setReviewText('');
      setNotice('তোমার রিভিউ যোগ হয়েছে।');
    } catch (e: any) {
      setNotice(e?.response?.data?.error || 'রিভিউ যোগ করা যায়নি।');
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    const url =
      window.location.origin +
      window.location.pathname +
      '#/app/' +
      selected?.id;
    try {
      await navigator.clipboard.writeText(url);
      setNotice('শেয়ার লিংক কপি হয়েছে।');
    } catch {
      setNotice(url);
    }
  }

  function goHome() {
    window.location.hash = '/';
    setSelected(null);
    setView('home');
  }

  const avg = reviews.length
    ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1)
    : '—';

  return (
    <div className="site-shell">
      <header className="topbar">
        <div className="nav-wrap">
          <button className="brand" onClick={goHome}>
            <span className="brand-mark">
              <Zap size={21} fill="currentColor" />
            </span>
            <span>
              App<span className="brand-blue">Nest</span>
              <small>SHARE WHAT YOU BUILD</small>
            </span>
          </button>
          <nav className="desktop-nav">
            <button
              className={view === 'home' ? 'nav-active' : ''}
              onClick={goHome}
            >
              Explore
            </button>
            <button
              className={view === 'publish' ? 'nav-active' : ''}
              onClick={() => {
                setSelected(null);
                setView('publish');
              }}
            >
              Publish an app
            </button>
            {user && (
              <button
                className={view === 'mine' ? 'nav-active' : ''}
                onClick={() => setView('mine')}
              >
                My apps
              </button>
            )}
            {user && <button className={view === 'admin' ? 'nav-active' : ''} onClick={loadAdmin}>Admin</button>}
          </nav>
          <div className="nav-actions">
            {user ? (
              <button className="profile-chip" onClick={() => setView('mine')}>
                <span className="avatar">
                  {(user.name || user.email || 'U').slice(0, 1).toUpperCase()}
                </span>
                <span>{user.name || 'My account'}</span>
              </button>
            ) : (
              <button className="sign-button" onClick={signIn}>
                <LogIn size={16} /> Sign in
              </button>
            )}
            <button
              className="mobile-menu"
              onClick={() => setMobileMenu(!mobileMenu)}
            >
              <Menu />
            </button>
          </div>
        </div>
        {mobileMenu && (
          <div className="mobile-nav">
            <button onClick={goHome}>Explore</button>
            <button
              onClick={() => {
                setView('publish');
                setMobileMenu(false);
              }}
            >
              Publish an app
            </button>
            {user && (
              <button
                onClick={() => {
                  setView('mine');
                  setMobileMenu(false);
                }}
              >
                My apps
              </button>
            )}
          </div>
        )}
      </header>

      {notice && (
        <div className="toast">
          <span>{notice}</span>
          <button onClick={() => setNotice('')}>
            <X size={16} />
          </button>
        </div>
      )}

      <main className="main-wrap">
        {!selected && view === 'home' && (
          <>
            <section className="hero">
              <div className="hero-copy">
                <div className="eyebrow">
                  <Globe2 size={14} /> THE OPEN APP DIRECTORY
                </div>
                <h1>
                  Your app.
                  <br />
                  <span>One public link.</span>
                </h1>
                <p>
                  Publish your app details, share it with everyone, and let
                  people discover what you’ve built.
                </p>
                <div className="hero-buttons">
                  <button
                    className="primary-btn"
                    onClick={() => setView('publish')}
                  >
                    <Plus size={18} /> Publish your app
                  </button>
                  <button
                    className="secondary-btn"
                    onClick={() =>
                      document
                        .getElementById('explore')
                        ?.scrollIntoView({ behavior: 'smooth' })
                    }
                  >
                    Explore apps <ArrowDownToLine size={16} />
                  </button>
                </div>
                <div className="hero-proof">
                  <span>
                    <ShieldCheck size={15} /> Public app pages
                  </span>
                  <span>
                    <Link2 size={15} /> Shareable links
                  </span>
                </div>
              </div>
              <div className="hero-art">
                <div className="orbit orbit-one"></div>
                <div className="orbit orbit-two"></div>
                <div className="floating-card card-back">
                  <div className="mini-icon purple">
                    <Gamepad2 />
                  </div>
                  <div>
                    <b>Pixel Quest</b>
                    <small>Indie game · Android</small>
                  </div>
                  <span className="tiny-star">★ 4.9</span>
                </div>
                <div className="floating-card card-front">
                  <div className="app-symbol">
                    <UploadCloud size={31} />
                  </div>
                  <b>Your next big idea</b>
                  <small>Ready to be discovered</small>
                  <div className="fake-progress">
                    <i />
                  </div>
                  <small className="blue-small">PUBLIC · SHAREABLE</small>
                </div>
                <div className="sparkle sparkle-a">✦</div>
                <div className="sparkle sparkle-b">✧</div>
              </div>
            </section>

            <section className="stats-strip">
              <div>
                <b>{apps.length}</b>
                <span>Public apps</span>
              </div>
              <div>
                <b>Open</b>
                <span>For creators</span>
              </div>
              <div>
                <b>1 link</b>
                <span>To share anywhere</span>
              </div>
            </section>

            <section id="explore" className="explore-section">
              <div className="section-heading">
                <div>
                  <div className="eyebrow">DISCOVER SOMETHING NEW</div>
                  <h2>Explore apps</h2>
                  <p>
                    Find useful tools, games and projects shared by creators.
                  </p>
                </div>
                <span className="live-label">
                  <i /> PUBLIC DIRECTORY
                </span>
              </div>
              <div className="search-box">
                <Search size={19} />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search apps, tools, games..."
                />
                <kbd>⌕</kbd>
              </div>
              <div className="category-row">
                {categories.map(c => (
                  <button
                    key={c}
                    onClick={() => setCategory(c)}
                    className={category === c ? 'category-active' : ''}
                  >
                    {c}
                  </button>
                ))}
              </div>
              {loading ? (
                <div className="loading">
                  <LoaderCircle className="spin" /> Loading public apps...
                </div>
              ) : visibleApps.length ? (
                <div className="app-grid">
                  {visibleApps.map(app => (
                    <button
                      className="app-card"
                      key={app.id}
                      onClick={() => openApp(app)}
                    >
                      <div className="app-card-top">
                        <img
                          src={app.iconUrl || ''}
                          onError={e => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                        <span className="app-fallback">
                          <Smartphone size={25} />
                        </span>
                        <span className="category-tag">{app.category}</span>
                      </div>
                      <div className="app-card-body">
                        <h3>{app.name}</h3>
                        <p>{app.description}</p>
                        <div className="card-meta">
                          <span>{app.developer || 'Independent creator'}</span>
                          <span>
                            <ArrowUpRight size={15} />
                          </span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="empty-state">
                  <div className="empty-icon">
                    <LayoutGrid size={27} />
                  </div>
                  <h3>
                    {search || category !== 'All apps'
                      ? 'No matching apps'
                      : 'Be the first to publish'}
                  </h3>
                  <p>
                    {search || category !== 'All apps'
                      ? 'Try another search or category.'
                      : 'Your app could be the first one in this public directory.'}
                  </p>
                  <button
                    className="primary-btn"
                    onClick={() => setView('publish')}
                  >
                    <Plus size={17} /> Publish an app
                  </button>
                </div>
              )}
            </section>
          </>
        )}

        {!selected && view === 'admin' && (
          <section className="form-page admin-page">
            <button className="back-link" onClick={goHome}><ArrowLeft size={16} /> Back to explore</button>
            <div className="form-intro"><div className="eyebrow">APPNEST CONTROL CENTER</div><h1>Admin dashboard</h1><p>Manage published apps, visibility and community reviews.</p></div>
            {adminLoading && <div className="loading"><LoaderCircle className="spin" /> Loading admin data...</div>}
            {adminError && <p className="admin-error">{adminError}</p>}
            {adminData && <>
              <div className="admin-stats">
                <div><b>{adminData.stats.totalApps}</b><span>Total apps</span></div>
                <div><b>{adminData.stats.publishedApps}</b><span>Published</span></div>
                <div><b>{adminData.stats.hiddenApps}</b><span>Hidden</span></div>
                <div><b>{adminData.stats.totalReviews}</b><span>Reviews</span></div>
              </div>
              <div className="admin-panel"><div className="admin-heading"><h2>App management</h2><button className="secondary-btn" onClick={loadAdmin}>Refresh</button></div>
                {adminData.apps.length ? adminData.apps.map((app: any) => <div className="admin-row" key={app.id}>
                  <div className="admin-row-info"><b>{app.name}</b><small>{app.category} · v{app.version} · {app.developer || 'Creator'}</small><span className={app.status === 'public' ? 'admin-status live' : 'admin-status'}>{app.status === 'public' ? 'Published' : 'Hidden'}</span></div>
                  <div className="admin-actions"><button className="secondary-btn" onClick={() => adminUpdate(app)}>{app.status === 'public' ? 'Hide' : 'Publish'}</button><button className="danger-btn" onClick={() => adminDeleteApp(app.id)}>Delete</button></div>
                </div>) : <p className="signin-hint">এখনো কোনো অ্যাপ নেই।</p>}
              </div>
              <div className="admin-panel"><h2>Review moderation</h2>
                {adminData.reviews.length ? adminData.reviews.map((r: any) => <div className="admin-row" key={r.id}><div className="admin-row-info"><b>{r.userName} · {'★'.repeat(r.rating)}</b><small>{r.comment}</small><span className="signin-hint">App ID: {r.appId}</span></div><button className="danger-btn" onClick={() => adminDeleteReview(r.id)}>Delete review</button></div>) : <p className="signin-hint">কোনো রিভিউ নেই।</p>}
              </div>
            </>}
          </section>
        )}

        {!selected && view === 'publish' && (
          <section className="form-page">
            <button className="back-link" onClick={goHome}>
              <ArrowLeft size={16} /> Back to explore
            </button>
            <div className="form-intro">
              <div className="eyebrow">CREATOR STUDIO</div>
              <h1>Publish your app</h1>
              <p>
                Add your app information and a download link. Your public page
                will be ready to share after publishing.
              </p>
            </div>
            <form className="publish-form" onSubmit={publish}>
              <div className="form-section-title">
                <span>01</span>
                <div>
                  <b>App information</b>
                  <small>Tell everyone what you’ve made.</small>
                </div>
              </div>
              <label>
                Application name *
                <input
                  required
                  maxLength={70}
                  value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. My Awesome App"
                />
              </label>
              <label>
                Short description *
                <textarea
                  required
                  maxLength={500}
                  rows={3}
                  value={form.description}
                  onChange={e =>
                    setForm({ ...form, description: e.target.value })
                  }
                  placeholder="What does your app do?"
                />
              </label>
              <div className="form-two">
                <label>
                  Category
                  <select
                    value={form.category}
                    onChange={e =>
                      setForm({ ...form, category: e.target.value })
                    }
                  >
                    {categories.slice(1).map(c => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Version
                  <input
                    value={form.version}
                    onChange={e =>
                      setForm({ ...form, version: e.target.value })
                    }
                    placeholder="1.0.0"
                  />
                </label>
              </div>
              <div className="form-two">
                <label>
                  App size
                  <input
                    value={form.size}
                    onChange={e => setForm({ ...form, size: e.target.value })}
                    placeholder="e.g. 45 MB"
                  />
                </label>
                <label>
                  Developer name
                  <input
                    value={form.developer}
                    onChange={e =>
                      setForm({ ...form, developer: e.target.value })
                    }
                    placeholder="Your name or studio"
                  />
                </label>
              </div>
              <div className="form-section-title separated">
                <span>02</span>
                <div>
                  <b>App media</b>
                  <small>Use direct image URLs for now.</small>
                </div>
              </div>
              <label>
                App logo / icon image
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={e => setIconFile(e.target.files?.[0] || null)}
                />
              </label>
              {iconFile && (
                <div className="media-file-preview">
                  <img src={URL.createObjectURL(iconFile)} alt="App icon preview" />
                  <span>{iconFile.name}</span>
                  <button type="button" onClick={() => setIconFile(null)} aria-label="Remove icon"><X size={16} /></button>
                </div>
              )}
              <label>
                App screenshots (select multiple)
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  onChange={e => {
                    const chosen = Array.from(e.target.files || []);
                    setScreenshotFiles(old => [...old, ...chosen].slice(0, MAX_SCREENSHOTS));
                    e.currentTarget.value = '';
                  }}
                />
              </label>
              <p className="signin-hint">একসাথে সর্বোচ্চ ৮টি স্ক্রিনশট · প্রতিটি সর্বোচ্চ ৪ MB · PNG, JPG বা WEBP</p>
              {!!screenshotFiles.length && (
                <div className="media-preview-grid">
                  {screenshotFiles.map((file, index) => (
                    <div className="media-preview-item" key={`${file.name}-${index}`}>
                      <img src={URL.createObjectURL(file)} alt={`Screenshot ${index + 1}`} />
                      <button type="button" onClick={() => setScreenshotFiles(old => old.filter((_, i) => i !== index))} aria-label="Remove screenshot"><X size={14} /></button>
                    </div>
                  ))}
                </div>
              )}
              <div className="form-section-title separated">
                <span>03</span>
                <div>
                  <b>Upload APK file</b>
                  <small>Choose the actual Android APK from your phone.</small>
                </div>
              </div>
              <label>
                Android APK file *
                <input
                  type="file"
                  accept=".apk,application/vnd.android.package-archive"
                  onChange={e => chooseFile(e.target.files?.[0] || null)}
                />
              </label>
              <p className="signin-hint">
                {apkFile ? `${apkFile.name} · ${formatSize(apkFile.size)} · Ready to upload` : 'শুধু .apk ফাইল · সর্বোচ্চ ৮০ MB'}
              </p>
              {busy && (
                <div className="upload-progress">
                  <div><span>Uploading APK...</span><b>{progress}%</b></div>
                  <div className="progress-track"><i style={{ width: progress + '%' }} /></div>
                </div>
              )}
              <div className="publish-note">
                <ShieldCheck size={18} />
                <span>
                  Only upload apps you own or have permission to share. Your APK will be hosted by AppNest and made available to download publicly.
                </span>
              </div>
              <button className="primary-btn submit-btn" disabled={busy || !apkFile}>
                {busy ? (
                  <LoaderCircle className="spin" />
                ) : (
                  <UploadCloud size={18} />
                )}{' '}
                {busy ? `Uploading ${progress}%...` : 'Upload APK & publish'}
              </button>
              {!user && (
                <p className="signin-hint">
                  You’ll be asked to sign in before publishing.
                </p>
              )}
            </form>
          </section>
        )}

        {!selected && view === 'mine' && (
          <section className="form-page">
            <button className="back-link" onClick={goHome}>
              <ArrowLeft size={16} /> Back to explore
            </button>
            <div className="form-intro">
              <div className="eyebrow">CREATOR STUDIO</div>
              <h1>My published apps</h1>
              <p>Manage and share the app pages you’ve published.</p>
            </div>
            <div className="mine-list">
              {mine.length ? (
                mine.map(app => (
                  <div className="mine-item" key={app.id}>
                    <div className="mine-icon">
                      {app.iconUrl ? <img src={app.iconUrl} /> : <Smartphone />}
                    </div>
                    <div className="mine-info">
                      <b>{app.name}</b>
                      <small>
                        {app.category} · v{app.version}
                      </small>
                    </div>
                    <button onClick={() => openApp(app)}>
                      Open page <ChevronRight size={16} />
                    </button>
                  </div>
                ))
              ) : (
                <div className="empty-state">
                  <h3>No apps published yet</h3>
                  <p>Publish your first app to get a public share link.</p>
                  <button
                    className="primary-btn"
                    onClick={() => setView('publish')}
                  >
                    <Plus size={17} /> Publish an app
                  </button>
                </div>
              )}
            </div>
          </section>
        )}

        {selected && (
          <section className="detail-page">
            <button className="back-link" onClick={goHome}>
              <ArrowLeft size={16} /> Back to apps
            </button>
            <div className="detail-hero">
              <div className="detail-icon">
                {selected.iconUrl ? (
                  <img
                    src={selected.iconUrl}
                    onError={e => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                ) : (
                  <Smartphone size={38} />
                )}
              </div>
              <div className="detail-main">
                <div className="eyebrow">
                  PUBLIC APP PAGE <BadgeCheck size={14} />
                </div>
                <h1>{selected.name}</h1>
                <p>
                  {selected.developer || 'Independent creator'} ·{' '}
                  {selected.category}
                </p>
                <div className="detail-stats">
                  <span>
                    <Star size={15} fill="#F5B942" /> {avg} ({reviews.length}{' '}
                    reviews)
                  </span>
                  <span>Version {selected.version || '—'}</span>
                  <span>{selected.size || 'Size not listed'}</span>
                </div>
              </div>
            </div>
            <div className="detail-actions">
              <button
                className="primary-btn download-btn"
                onClick={() => downloadApp(selected)}
              >
                <ArrowDownToLine size={19} /> Download APK{' '}
                <ExternalLink size={15} />
              </button>
              <button className="secondary-btn" onClick={copyLink}>
                <Copy size={17} /> Copy share link
              </button>
            </div>
            <div className="detail-columns">
              <div className="detail-content">
                <section className="detail-panel">
                  <div className="panel-title">
                    <h2>About this app</h2>
                    <span className="category-tag">{selected.category}</span>
                  </div>
                  <p className="description-text">{selected.description}</p>
                </section>
                {!!selected.screenshots?.length && (
                  <section className="detail-panel">
                    <h2>App screenshots</h2>
                    <div className="screenshots">
                      {selected.screenshots.map((s, i) => (
                        <img
                          key={i}
                          src={s}
                          alt={'App screenshot ' + (i + 1)}
                        />
                      ))}
                    </div>
                  </section>
                )}
                <section className="detail-panel">
                  <div className="panel-title">
                    <h2>User reviews</h2>
                    <span className="review-count">
                      {reviews.length} reviews
                    </span>
                  </div>
                  <form className="review-form" onSubmit={submitReview}>
                    <div className="rating-picker">
                      <span>Your rating</span>
                      {[1, 2, 3, 4, 5].map(n => (
                        <button
                          type="button"
                          key={n}
                          onClick={() => setRating(n)}
                          className={n <= rating ? 'star-on' : ''}
                        >
                          <Star size={19} fill="currentColor" />
                        </button>
                      ))}
                    </div>
                    <textarea
                      rows={3}
                      value={reviewText}
                      onChange={e => setReviewText(e.target.value)}
                      placeholder="Share your experience with this app..."
                    />
                    <button
                      className="primary-btn review-submit"
                      disabled={busy || !reviewText.trim()}
                    >
                      <Send size={15} /> Post review
                    </button>
                  </form>
                  {reviews.length ? (
                    reviews.map(r => (
                      <div className="review-item" key={r.id}>
                        <div className="review-avatar">
                          {(r.userName || 'U').slice(0, 1).toUpperCase()}
                        </div>
                        <div>
                          <b>{r.userName}</b>
                          <div className="review-stars">
                            {'★'.repeat(r.rating)}
                            <span>{'★'.repeat(5 - r.rating)}</span>
                          </div>
                          <p>{r.comment}</p>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="no-reviews">
                      No reviews yet. Be the first to share your experience.
                    </div>
                  )}
                </section>
              </div>
              <aside className="detail-sidebar">
                <div className="side-panel">
                  <h3>App details</h3>
                  <div>
                    <span>Version</span>
                    <b>{selected.version || 'Not listed'}</b>
                  </div>
                  <div>
                    <span>Size</span>
                    <b>{selected.size || 'Not listed'}</b>
                  </div>
                  <div>
                    <span>Category</span>
                    <b>{selected.category}</b>
                  </div>
                  <div>
                    <span>Developer</span>
                    <b>{selected.developer || 'Independent creator'}</b>
                  </div>
                  <div>
                    <span>Published</span>
                    <b>{new Date(selected.createdAt).toLocaleDateString()}</b>
                  </div>
                </div>
                <div className="side-panel share-panel">
                  <div className="share-icon">
                    <Link2 />
                  </div>
                  <h3>Share this app</h3>
                  <p>Let others discover what you’ve built.</p>
                  <button className="secondary-btn full-btn" onClick={copyLink}>
                    <Copy size={15} /> Copy public link
                  </button>
                </div>
              </aside>
            </div>
          </section>
        )}
      </main>
      <footer>
        <div className="footer-inner">
          <div className="brand footer-brand">
            <span className="brand-mark">
              <Zap size={18} fill="currentColor" />
            </span>
            <span>
              App<span className="brand-blue">Nest</span>
              <small>SHARE WHAT YOU BUILD</small>
            </span>
          </div>
          <p>A public home for apps made by everyone.</p>
          <span>© {new Date().getFullYear()} AppNest</span>
        </div>
      </footer>
    </div>
  );
}
export default App;
