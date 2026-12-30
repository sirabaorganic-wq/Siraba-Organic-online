/**
 * Vercel Serverless Function: /api/sitemap (rewritten from /sitemap.xml)
 *
 * Dynamically generates https://www.sirabaorganic.com/sitemap.xml from:
 *  - 25 canonical static storefront/vendor/legal routes
 *  - Live active & public products from GET /api/products
 *  - Live published & approved blog articles from GET /api/blogs
 *
 * Resilience & Caching:
 *  - Uses Promise.allSettled + warm-instance fallback so a single API hiccup
 *    or Render cold start never breaks /sitemap.xml with HTTP 503.
 *  - Caches hourly at Vercel Edge (s-maxage=3600) with 24h stale-while-revalidate.
 */

const BASE_URL = 'https://www.sirabaorganic.com';
const API_BASE = (
  process.env.SEO_DATA_API_URL ||
  process.env.VITE_API_BASE_URL ||
  'https://siraba-organic-online.onrender.com/api'
).replace(/\/+$/, '');

const FETCH_TIMEOUT_MS = Number(process.env.SITEMAP_API_TIMEOUT_MS || 15000);

// Warm-instance fallback cache in case of transient backend cold-start/timeout
let lastGoodProducts = null;
let lastGoodBlogs = null;

const STATIC_ROUTES = [
  { loc: '/', priority: '1.0', changefreq: 'daily' },
  { loc: '/shop', priority: '0.9', changefreq: 'daily' },
  { loc: '/certifications', priority: '0.9', changefreq: 'monthly' },
  { loc: '/organic-certification-guide', priority: '0.8', changefreq: 'monthly' },
  { loc: '/quality-promise', priority: '0.8', changefreq: 'monthly' },
  { loc: '/about', priority: '0.7', changefreq: 'monthly' },
  { loc: '/why-siraba', priority: '0.7', changefreq: 'monthly' },
  { loc: '/b2b', priority: '0.8', changefreq: 'weekly' },
  { loc: '/blog', priority: '0.8', changefreq: 'weekly' },
  { loc: '/faq', priority: '0.7', changefreq: 'monthly' },
  { loc: '/founder-faqs', priority: '0.7', changefreq: 'monthly' },
  { loc: '/contact', priority: '0.7', changefreq: 'monthly' },
  { loc: '/shipping-policy', priority: '0.5', changefreq: 'monthly' },
  { loc: '/refund-policy', priority: '0.5', changefreq: 'monthly' },
  { loc: '/privacy-policy', priority: '0.5', changefreq: 'monthly' },
  { loc: '/terms', priority: '0.5', changefreq: 'monthly' },
  { loc: '/vendor', priority: '0.7', changefreq: 'monthly' },
  { loc: '/vendor-qualification', priority: '0.6', changefreq: 'monthly' },
  { loc: '/vendor-benefits', priority: '0.6', changefreq: 'monthly' },
  { loc: '/vendor/badges', priority: '0.6', changefreq: 'monthly' },
  { loc: '/vendor-onboarding-guide', priority: '0.6', changefreq: 'monthly' },
  { loc: '/vendor-onboarding-checklist', priority: '0.6', changefreq: 'monthly' },
  { loc: '/vendor-verification-policies', priority: '0.6', changefreq: 'monthly' },
  { loc: '/vendor-terms-and-conditions', priority: '0.6', changefreq: 'monthly' },
  { loc: '/vendor-faq', priority: '0.6', changefreq: 'monthly' },
];

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toIsoDate(value, fallbackDate) {
  if (!value) return fallbackDate;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return fallbackDate;
  return d.toISOString().split('T')[0];
}

async function fetchJsonArray(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Siraba-Sitemap-Generator/1.0',
      },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} from ${url}`);
    }
    const data = await response.json();
    if (!Array.isArray(data)) {
      throw new Error(`Expected JSON array from ${url}`);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).send('Method Not Allowed');
  }

  const today = new Date().toISOString().split('T')[0];

  const [productsResult, blogsResult] = await Promise.allSettled([
    fetchJsonArray(`${API_BASE}/products`),
    fetchJsonArray(`${API_BASE}/blogs`),
  ]);

  let products = [];
  let productsFresh = false;
  if (productsResult.status === 'fulfilled') {
    products = productsResult.value.filter(
      (p) =>
        p &&
        p.isPublic !== false &&
        p.isActive !== false &&
        typeof p.slug === 'string' &&
        p.slug.trim().length > 0
    );
    lastGoodProducts = products;
    productsFresh = true;
  } else {
    console.warn('[sitemap.mjs] Products API fetch failed:', productsResult.reason?.message || productsResult.reason);
    if (Array.isArray(lastGoodProducts)) {
      products = lastGoodProducts;
    }
  }

  let blogs = [];
  let blogsFresh = false;
  if (blogsResult.status === 'fulfilled') {
    blogs = blogsResult.value.filter(
      (b) =>
        b &&
        b.published === true &&
        b.approvalStatus !== 'pending' &&
        b.approvalStatus !== 'rejected' &&
        typeof b.slug === 'string' &&
        b.slug.trim().length > 0
    );
    lastGoodBlogs = blogs;
    blogsFresh = true;
  } else {
    console.warn('[sitemap.mjs] Blogs API fetch failed:', blogsResult.reason?.message || blogsResult.reason);
    if (Array.isArray(lastGoodBlogs)) {
      blogs = lastGoodBlogs;
    }
  }

  const seenUrls = new Set();
  const urlEntries = [];

  const pushEntry = (loc, lastmod, changefreq, priority) => {
    if (seenUrls.has(loc)) return;
    seenUrls.add(loc);
    urlEntries.push(
      `  <url>\n` +
        `    <loc>${escapeXml(loc)}</loc>\n` +
        `    <lastmod>${escapeXml(lastmod)}</lastmod>\n` +
        `    <changefreq>${escapeXml(changefreq)}</changefreq>\n` +
        `    <priority>${escapeXml(priority)}</priority>\n` +
        `  </url>`
    );
  };

  for (const r of STATIC_ROUTES) {
    pushEntry(`${BASE_URL}${r.loc}`, today, r.changefreq, r.priority);
  }

  for (const p of products) {
    const slug = encodeURIComponent(p.slug.trim());
    const lastmod = toIsoDate(p.updatedAt || p.createdAt, today);
    pushEntry(`${BASE_URL}/product/${slug}`, lastmod, 'weekly', '0.8');
  }

  for (const b of blogs) {
    const slug = encodeURIComponent(b.slug.trim());
    const lastmod = toIsoDate(b.updatedAt || b.createdAt, today);
    pushEntry(`${BASE_URL}/blog/${slug}`, lastmod, 'monthly', '0.7');
  }

  const xml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    `${urlEntries.join('\n')}\n` +
    `</urlset>\n`;

  // Hourly edge cache when both upstream APIs succeeded; short cache on degraded response
  const isComplete = productsFresh && blogsFresh;
  const cacheControl = isComplete
    ? 'public, s-maxage=3600, stale-while-revalidate=86400'
    : 'public, s-maxage=120, stale-while-revalidate=3600';

  res.status(200);
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('X-Sitemap-Source', 'vercel-serverless-dynamic');
  res.setHeader('X-Sitemap-Status', isComplete ? 'complete' : 'degraded');

  if (req.method === 'HEAD') {
    return res.end();
  }
  return res.send(xml);
}
