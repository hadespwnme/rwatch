#!/usr/bin/env node
// Script ini dijalankan LOKAL untuk scrape dan isi DB Turso.
// Usage: node scripts/scrape.mjs <url>
// Contoh: node scripts/scrape.mjs https://tv1.nontondrama.vip/royal-betrothal-2026

import { createClient } from "@libsql/client";
import * as cheerio from "cheerio";
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

// ── Load env manual (tanpa dotenv) ───────────────────────────────────────────
function loadEnv() {
  try {
    const envPath = join(__dirname, "../.env");
    const lines = readFileSync(envPath, "utf-8").split("\n");
    for (const line of lines) {
      const [key, ...rest] = line.split("=");
      if (key && rest.length) process.env[key.trim()] = rest.join("=").trim();
    }
  } catch {}
}

loadEnv();

const TURSO_URL = process.env.TURSO_URL;
const TURSO_AUTH_TOKEN = process.env.TURSO_AUTH_TOKEN;

if (!TURSO_URL || !TURSO_AUTH_TOKEN) {
  console.error("❌ Set TURSO_URL dan TURSO_AUTH_TOKEN di .env");
  process.exit(1);
}

const db = createClient({ url: TURSO_URL, authToken: TURSO_AUTH_TOKEN });

const BASE_URL = "https://tv1.nontondrama.vip";

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
  "Referer": "https://tv1.nontondrama.vip/",
};

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function fetchHtml(url, attempt = 1) {
  try {
    const res = await fetch(url, { headers: HEADERS });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } catch (err) {
    if (attempt >= 3) throw err;
    console.log(`  ⚠ Retry ${attempt}/3 untuk ${url}`);
    await sleep(attempt * 2000);
    return fetchHtml(url, attempt + 1);
  }
}

function toSlug(url) {
  return url.replace(/\/$/, "").split("/").pop() ?? url;
}

function toFullUrl(href) {
  return href.startsWith("http") ? href : `${BASE_URL}${href}`;
}

function parseSeasonEp(slug) {
  const m = slug.match(/season-(\d+)-episode-(\d+)/i);
  if (!m) return null;
  return [parseInt(m[1]), parseInt(m[2])];
}

function detectProvider(url) {
  if (url.includes("/p2p/")) return "p2p";
  if (url.includes("/cast/")) return "cast";
  if (url.includes("/hydrax/")) return "hydrax";
  return url.split("/").slice(-2, -1)[0] ?? "unknown";
}

// ── Migration ────────────────────────────────────────────────────────────────
async function migrate() {
  const sql = readFileSync(join(__dirname, "../migrations/001_init.sql"), "utf-8");
  for (const stmt of sql.split(";")) {
    const s = stmt.trim();
    if (s) await db.execute(s);
  }
}

// ── Scrape series page ───────────────────────────────────────────────────────
async function scrapeSeries(url) {
  const fullUrl = toFullUrl(url);
  const slug = toSlug(fullUrl);
  console.log(`\n📺 Scraping series: ${fullUrl}`);

  const html = await fetchHtml(fullUrl);
  const $ = cheerio.load(html);

  const title = $("h1").first().text().trim() || slug;
  const description = $(".desc, .sinopsis").first().text().trim() || null;
  const year = parseInt($("span.year, .info-year").first().text()) || null;
  const country = $("a[href*='/country/']").first().text().trim() || null;
  const genres = [...new Set($("a[href*='/genre/']").map((_, el) => $(el).text().trim()).get().filter(Boolean))];
  const rating = parseFloat($(".imdb, .rating-value, span.rating").first().text()) || null;
  const poster_url = $("img.poster, .poster img").first().attr("src") ?? null;
  const status = $(".status, span.complete, span.ongoing").first().text().trim().toLowerCase() || null;
  const total_eps = parseInt($("span.eps, .total-eps").first().text().replace(/EPS/i, "")) || null;

  // Episode links
  const seen = new Set();
  const episodeLinks = [];
  $("a[href*='-episode-']").each((_, el) => {
    const href = $(el).attr("href");
    if (!href) return;
    const pageUrl = toFullUrl(href);
    const epSlug = toSlug(pageUrl);
    if (seen.has(epSlug)) return;
    seen.add(epSlug);
    const parsed = parseSeasonEp(epSlug);
    if (!parsed) return;
    const [season, episode] = parsed;
    episodeLinks.push({ slug: epSlug, pageUrl, season, episode });
  });

  episodeLinks.sort((a, b) => a.season - b.season || a.episode - b.episode);

  // Situs hanya menampilkan link episode pertama + terakhir di halaman series.
  // Kalau episode lebih sedikit dari total_eps, generate semua URL.
  const expectedTotal = total_eps || episodeLinks.reduce((m, e) => Math.max(m, e.episode), 0);
  if (episodeLinks.length < expectedTotal && expectedTotal > 0) {
    console.log(`  ⚠ Hanya ${episodeLinks.length} link ditemukan, generate semua ${expectedTotal} episode...`);
    const generated = [];
    // Ambil tahun dari slug series itu sendiri (paling akurat)
    const slugYearMatch = slug.match(/-(\d{4})$/);
    const seriesBase = slug.replace(/-\d{4}$/, "");
    const seriesYear = slugYearMatch ? parseInt(slugYearMatch[1]) : (year || new Date().getFullYear());
    for (let ep = 1; ep <= expectedTotal; ep++) {
      const epSlug = `${seriesBase}-season-1-episode-${ep}-${seriesYear}`;
      generated.push({ slug: epSlug, pageUrl: `${BASE_URL}/${epSlug}`, season: 1, episode: ep });
    }
    console.log(`  ✓ "${title}" — ${generated.length} episode (generated)`);
    return { slug, title, year, country, genres, status, total_eps, rating, poster_url, description, episodeLinks: generated };
  }

  console.log(`  ✓ "${title}" — ${episodeLinks.length} episode ditemukan`);
  return { slug, title, year, country, genres, status, total_eps, rating, poster_url, description, episodeLinks };
}

// ── Scrape episode page ──────────────────────────────────────────────────────
async function scrapeEpisode(url) {
  const fullUrl = toFullUrl(url);
  const slug = toSlug(fullUrl);
  const html = await fetchHtml(fullUrl);
  const $ = cheerio.load(html);

  const title = $("h1").first().text().trim() || null;
  const seen = new Set();
  const players = [];

  $("a[href*='videonode.de/iframe3']").each((_, el) => {
    const href = $(el).attr("href");
    if (!href) return;
    const provider = detectProvider(href);
    if (seen.has(provider)) return;
    seen.add(provider);
    players.push({ provider, iframeUrl: href });
  });

  const parsed = parseSeasonEp(slug);
  const [season, episode] = parsed ?? [1, 0];
  return { slug, pageUrl: fullUrl, season, episode, title, players };
}

// ── DB helpers ───────────────────────────────────────────────────────────────
async function upsertSeries(s) {
  await db.execute({
    sql: `INSERT INTO series (slug, title, year, country, genres, status, total_eps, rating, poster_url, description)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(slug) DO UPDATE SET
            title=excluded.title, year=excluded.year, country=excluded.country,
            genres=excluded.genres, status=excluded.status, total_eps=excluded.total_eps,
            rating=excluded.rating, poster_url=excluded.poster_url,
            description=excluded.description,
            scraped_at=strftime('%Y-%m-%dT%H:%M:%SZ','now')`,
    args: [s.slug, s.title, s.year, s.country, JSON.stringify(s.genres),
           s.status, s.total_eps, s.rating, s.poster_url, s.description],
  });
  const r = await db.execute({ sql: "SELECT id FROM series WHERE slug=?", args: [s.slug] });
  return Number(r.rows[0].id);
}

async function upsertEpisode(seriesId, ep) {
  await db.execute({
    sql: `INSERT INTO episodes (series_id, season, episode, title, slug, page_url)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(slug) DO UPDATE SET
            title=excluded.title, page_url=excluded.page_url,
            scraped_at=strftime('%Y-%m-%dT%H:%M:%SZ','now')`,
    args: [seriesId, ep.season, ep.episode, ep.title, ep.slug, ep.pageUrl],
  });
  const r = await db.execute({ sql: "SELECT id FROM episodes WHERE slug=?", args: [ep.slug] });
  return Number(r.rows[0].id);
}

async function upsertPlayer(epId, provider, iframeUrl) {
  await db.execute({
    sql: `INSERT INTO player_urls (episode_id, provider, iframe_url)
          VALUES (?, ?, ?)
          ON CONFLICT(episode_id, provider) DO UPDATE SET
            iframe_url=excluded.iframe_url,
            scraped_at=strftime('%Y-%m-%dT%H:%M:%SZ','now')`,
    args: [epId, provider, iframeUrl],
  });
}

// ── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  const targetUrl = process.argv[2] || "https://tv1.nontondrama.vip/royal-betrothal-2026";

  console.log("🔧 Menjalankan migration...");
  await migrate();

  const series = await scrapeSeries(targetUrl);
  const seriesId = await upsertSeries(series);
  console.log(`  💾 Series tersimpan (id: ${seriesId})`);

  const total = series.episodeLinks.length;
  let saved = 0, failed = 0;

  for (let i = 0; i < series.episodeLinks.length; i++) {
    const link = series.episodeLinks[i];
    process.stdout.write(`\r  📥 Episode ${i + 1}/${total} ...        `);

    try {
      const ep = await scrapeEpisode(link.pageUrl);
      const epId = await upsertEpisode(seriesId, ep);
      for (const p of ep.players) {
        await upsertPlayer(epId, p.provider, p.iframeUrl);
      }
      saved++;
    } catch (err) {
      failed++;
      console.log(`\n  ✗ Gagal ep ${link.episode}: ${err.message}`);
    }

    // Delay sopan agar tidak diblokir
    await sleep(600);
  }

  console.log(`\n\n✅ Selesai!`);
  console.log(`   Series  : ${series.title}`);
  console.log(`   Episode : ${saved} berhasil, ${failed} gagal`);
  console.log(`\n🌐 Buka: https://rwatch-node.vercel.app`);

  process.exit(0);
}

main().catch(err => {
  console.error("\n❌ Error:", err.message);
  process.exit(1);
});
