import { Hono } from 'hono';
import type { AppEnv } from './middleware';

export const updateRoutes = new Hono<AppEnv>();

const DEFAULT_GITHUB_REPO = 'Greenwiches/HarryPotterClock';
const CACHE_TTL_MS = 5 * 60_000;

interface CachedRelease {
  repo: string;
  fetchedAt: number;
  tagName: string;
  versionName: string;
  versionCode: number;
  releaseNotes: string;
  publishedAt: string | null;
  apkName: string | null;
  apkSize: number;
  sha256: string | null;
  githubDownloadUrl: string | null;
}

let releaseCache: CachedRelease | null = null;

/** 将 semver 标签（如 v1.7.0 / 1.7）转换为可比较整数版本号 */
export function parseVersionCode(tagOrName: string): number {
  const clean = tagOrName.trim().replace(/^v/i, '').split('-')[0];
  const parts = clean.split('.').map((p) => Number.parseInt(p, 10));
  const major = Number.isFinite(parts[0]) ? Math.max(0, parts[0]) : 0;
  const minor = Number.isFinite(parts[1]) ? Math.max(0, Math.min(99, parts[1])) : 0;
  const patch = Number.isFinite(parts[2]) ? Math.max(0, Math.min(99, parts[2])) : 0;
  return major * 10000 + minor * 100 + patch;
}

function resolveRepo(raw?: string): string {
  const trimmed = raw?.trim();
  if (trimmed && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(trimmed)) {
    return trimmed;
  }
  return DEFAULT_GITHUB_REPO;
}

/** 零限流主路：解析 GitHub Web /releases/latest 302 Location（不消耗 REST API 配额） */
async function fetchViaWebRedirect(repo: string): Promise<CachedRelease> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`https://github.com/${repo}/releases/latest`, {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'User-Agent': 'WeasleyClock-Updater/1.7',
      },
    });
    const loc = res.headers.get('location') ?? '';
    const m = loc.match(/\/releases\/tag\/([^/?#]+)/i);
    if (!m?.[1]) {
      throw new Error(`未从 GitHub 重定向解析到版本号（HTTP ${res.status}）`);
    }
    const tagName = decodeURIComponent(m[1]).trim();
    const versionName = tagName.replace(/^v/i, '') || '0.0.0';
    const apkName = `WeasleyClock-${tagName}-android.apk`;
    const githubDownloadUrl = `https://github.com/${repo}/releases/download/${encodeURIComponent(tagName)}/${encodeURIComponent(apkName)}`;

    let apkSize = 0;
    try {
      const headRes = await fetch(githubDownloadUrl, {
        method: 'HEAD',
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'User-Agent': 'WeasleyClock-Updater/1.7' },
      });
      if (headRes.ok) {
        apkSize = Number(headRes.headers.get('content-length') ?? 0);
      }
    } catch {
      // 忽略 HEAD 探测失败，不影响主下载链路
    }

    return {
      repo,
      fetchedAt: Date.now(),
      tagName,
      versionName,
      versionCode: parseVersionCode(versionName),
      releaseNotes: `最新版本 ${tagName}（支持同签名覆盖升级，保留全部数据与登录态）`,
      publishedAt: null,
      apkName,
      apkSize,
      sha256: null,
      githubDownloadUrl,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** 备路：GitHub REST API（提供完整 Release Notes 与 SHA-256，可能受共享 IP 匿名限流） */
async function fetchViaRestApi(repo: string): Promise<CachedRelease> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      signal: controller.signal,
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'WeasleyClock-Updater/1.7',
      },
    });
    if (!res.ok) {
      throw new Error(`GitHub Release 查询失败（HTTP ${res.status}）`);
    }
    const json = (await res.json()) as {
      tag_name?: string;
      body?: string;
      published_at?: string;
      assets?: Array<{
        name?: string;
        size?: number;
        digest?: string;
        browser_download_url?: string;
      }>;
    };
    const tagName = String(json.tag_name ?? '').trim();
    const versionName = tagName.replace(/^v/i, '') || '0.0.0';
    const apkAsset = (json.assets ?? []).find((a) => String(a.name ?? '').toLowerCase().endsWith('.apk')) ?? null;
    const rawDigest = apkAsset?.digest ?? null;
    const sha256 = rawDigest && rawDigest.startsWith('sha256:') ? rawDigest.slice(7) : null;

    return {
      repo,
      fetchedAt: Date.now(),
      tagName,
      versionName,
      versionCode: parseVersionCode(versionName),
      releaseNotes: String(json.body ?? '').slice(0, 2000),
      publishedAt: json.published_at ?? null,
      apkName: apkAsset?.name ?? null,
      apkSize: Number(apkAsset?.size ?? 0),
      sha256,
      githubDownloadUrl: apkAsset?.browser_download_url ?? null,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLatestRelease(repo: string, forceRefresh = false): Promise<CachedRelease> {
  const now = Date.now();
  if (!forceRefresh && releaseCache && releaseCache.repo === repo && now - releaseCache.fetchedAt < CACHE_TTL_MS) {
    return releaseCache;
  }

  let cached: CachedRelease;
  try {
    cached = await fetchViaRestApi(repo);
  } catch {
    // Cloudflare 共享 IP 触发 GitHub REST API 403 匿名限流时，自动切换零限流 302 重定向解析
    cached = await fetchViaWebRedirect(repo);
  }
  releaseCache = cached;
  return cached;
}

/** 查询 GitHub 最新正式 Release 信息（供 App 静默检查推送更新） */
updateRoutes.get('/latest-release', async (c) => {
  const repo = resolveRepo(c.env.GITHUB_REPO);
  const force = c.req.query('refresh') === '1';
  try {
    const info = await fetchLatestRelease(repo, force);
    c.header('Cache-Control', 'public, max-age=300');
    return c.json({
      ok: true,
      repo: info.repo,
      tagName: info.tagName,
      versionName: info.versionName,
      versionCode: info.versionCode,
      releaseNotes: info.releaseNotes,
      publishedAt: info.publishedAt,
      apkName: info.apkName,
      apkSize: info.apkSize,
      sha256: info.sha256,
      githubDownloadUrl: info.githubDownloadUrl,
      proxyDownloadUrl: '/api/app/download-latest',
    });
  } catch (err) {
    return c.json(
      { ok: false, error: err instanceof Error ? err.message : '暂时无法获取最新版本信息' },
      502
    );
  }
});

/** 免代理流式代理下载最新 Release APK（严格校验 GitHub 官方下载前缀防 SSRF） */
updateRoutes.get('/download-latest', async (c) => {
  const repo = resolveRepo(c.env.GITHUB_REPO);
  let info: CachedRelease;
  try {
    info = await fetchLatestRelease(repo, false);
  } catch (err) {
    return c.json(
      { ok: false, error: err instanceof Error ? err.message : '获取最新安装包失败' },
      502
    );
  }

  const targetUrl = info.githubDownloadUrl ?? '';
  const allowedPrefix = `https://github.com/${repo}/releases/download/`;
  if (!targetUrl.startsWith(allowedPrefix)) {
    return c.json({ ok: false, error: '最新版本未包含合法 APK 安装包' }, 404);
  }

  const upstream = await fetch(targetUrl, {
    redirect: 'follow',
    headers: { 'User-Agent': 'WeasleyClock-Updater/1.7' },
  });
  if (!upstream.ok || !upstream.body) {
    return c.json({ ok: false, error: `上游下载失败（HTTP ${upstream.status}）` }, 502);
  }

  const safeName = (info.apkName || `WeasleyClock-${info.tagName || 'latest'}.apk`).replace(/[^A-Za-z0-9._-]/g, '_');
  const headers = new Headers();
  headers.set('Content-Type', 'application/vnd.android.package-archive');
  headers.set('Content-Disposition', `attachment; filename="${safeName}"`);
  const contentLen = upstream.headers.get('content-length');
  if (contentLen) headers.set('Content-Length', contentLen);
  headers.set('Cache-Control', 'public, max-age=300');

  return new Response(upstream.body, { status: 200, headers });
});
