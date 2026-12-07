import * as cheerio from "cheerio";
import { EpisodeLink, ScrapedEpisode, ScrapedPlayer, ScrapedSeries } from "./types";

const BASE_URL = "https://tv1.nontondrama.vip";

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.5",
};

async function fetchHtml(url: string): Promise<string> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: HEADERS });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.text();
    } catch (err) {
      if (attempt === 3) throw err;
      await sleep(attempt * 1000);
    }
  }
  throw new Error("All retries failed");
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function toFullUrl(href: string): string {
  return href.startsWith("http") ? href : `${BASE_URL}${href}`;
}

function toSlug(url: string): string {
  return url.replace(/\/$/, "").split("/").pop() ?? url;
}

function parseSeasonEpisode(slug: string): [number, number] | null {
  const m = slug.match(/season-(\d+)-episode-(\d+)/i);
  if (!m) return null;
  return [parseInt(m[1]), parseInt(m[2])];
}

function detectProvider(url: string): string {
  if (url.includes("/p2p/")) return "p2p";
  if (url.includes("/cast/")) return "cast";
  if (url.includes("/hydrax/")) return "hydrax";
  const parts = url.split("/");
  return parts[parts.length - 2] ?? "unknown";
}

// ── Scrape series page ────────────────────────────────────────────────────────

export async function scrapeSeries(seriesUrl: string): Promise<ScrapedSeries> {
  const fullUrl = toFullUrl(seriesUrl);
  const slug = toSlug(fullUrl);

  const html = await fetchHtml(fullUrl);
  const $ = cheerio.load(html);

  const title = $("h1").first().text().trim() || slug;

  const description = $(".desc, .sinopsis, p.description").first().text().trim() || null;

  const year = (() => {
    const t = $("span.year, .info-year").first().text().trim();
    const n = parseInt(t);
    return isNaN(n) ? null : n;
  })();

  const country = $("a[href*='/country/']").first().text().trim() || null;

  const genres = Array.from(
    new Set(
      $("a[href*='/genre/']")
        .map((_, el) => $(el).text().trim())
        .get()
        .filter(Boolean)
    )
  );

  const rating = (() => {
    const t = $(".imdb, .rating-value, span.rating").first().text().trim();
    const n = parseFloat(t);
    return isNaN(n) ? null : n;
  })();

  const poster_url =
    $("img.poster, .poster img, img[alt*='poster']").first().attr("src") ?? null;

  const status =
    $(".status, span.complete, span.ongoing").first().text().trim().toLowerCase() || null;

  const total_eps = (() => {
    const t = $("span.eps, .total-eps").first().text().replace(/EPS/i, "").trim();
    const n = parseInt(t);
    return isNaN(n) ? null : n;
  })();

  // Episode links
  const seen = new Set<string>();
  const episodeLinks: EpisodeLink[] = [];

  $("a[href*='-episode-']").each((_, el) => {
    const href = $(el).attr("href");
    if (!href) return;

    const pageUrl = toFullUrl(href);
    const epSlug = toSlug(pageUrl);
    if (seen.has(epSlug)) return;
    seen.add(epSlug);

    const parsed = parseSeasonEpisode(epSlug);
    if (!parsed) return;
    const [season, episode] = parsed;

    episodeLinks.push({ slug: epSlug, pageUrl, season, episode });
  });

  episodeLinks.sort((a, b) =>
    a.season !== b.season ? a.season - b.season : a.episode - b.episode
  );

  console.log(`[scraper] Series "${title}" — ${episodeLinks.length} episodes found`);

  return {
    slug, title, year, country, genres,
    status, total_eps, rating, poster_url, description,
    episodeLinks,
  };
}

// ── Scrape episode page ───────────────────────────────────────────────────────

export async function scrapeEpisode(episodeUrl: string): Promise<ScrapedEpisode> {
  const fullUrl = toFullUrl(episodeUrl);
  const slug = toSlug(fullUrl);

  const html = await fetchHtml(fullUrl);
  const $ = cheerio.load(html);

  const title = $("h1").first().text().trim() || null;

  const seen = new Set<string>();
  const players: ScrapedPlayer[] = [];

  $("a[href*='videonode.de/iframe3']").each((_, el) => {
    const href = $(el).attr("href");
    if (!href) return;
    const provider = detectProvider(href);
    if (seen.has(provider)) return;
    seen.add(provider);
    players.push({ provider, iframeUrl: href });
  });

  const parsed = parseSeasonEpisode(slug);
  const [season, episode] = parsed ?? [1, 0];

  console.log(`[scraper] Episode S${season}E${episode} — ${players.length} player(s)`);

  return { slug, pageUrl: fullUrl, season, episode, title, players };
}

// ── Scrape full series (metadata + all episodes) ──────────────────────────────

export async function scrapeFullSeries(
  seriesUrl: string
): Promise<{ series: ScrapedSeries; episodes: ScrapedEpisode[] }> {
  const series = await scrapeSeries(seriesUrl);
  const episodes: ScrapedEpisode[] = [];

  for (const link of series.episodeLinks) {
    try {
      const ep = await scrapeEpisode(link.pageUrl);
      episodes.push(ep);
    } catch (err) {
      console.error(`[scraper] Failed ${link.pageUrl}:`, err);
    }
    await sleep(500);
  }

  return { series, episodes };
}
