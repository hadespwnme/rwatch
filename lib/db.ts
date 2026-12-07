import { createClient, Client } from "@libsql/client";
import { readFileSync } from "fs";
import { join } from "path";
import {
  Series,
  Episode,
  PlayerUrl,
  ScrapedSeries,
  ScrapedEpisode,
} from "./types";

let _client: Client | null = null;

export function getClient(): Client {
  if (_client) return _client;

  const url = process.env.TURSO_URL;
  const authToken = process.env.TURSO_AUTH_TOKEN;

  if (!url) throw new Error("TURSO_URL env var is required");
  if (!authToken) throw new Error("TURSO_AUTH_TOKEN env var is required");

  _client = createClient({ url, authToken });
  return _client;
}

export async function runMigrations(): Promise<void> {
  const client = getClient();
  const sql = readFileSync(
    join(process.cwd(), "migrations", "001_init.sql"),
    "utf-8"
  );

  for (const stmt of sql.split(";")) {
    const s = stmt.trim();
    if (s) await client.execute(s);
  }
}

// ── Series ────────────────────────────────────────────────────────────────────

export async function upsertSeries(s: ScrapedSeries): Promise<number> {
  const client = getClient();
  const genresJson = JSON.stringify(s.genres);

  await client.execute({
    sql: `INSERT INTO series (slug, title, year, country, genres, status, total_eps, rating, poster_url, description)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(slug) DO UPDATE SET
            title = excluded.title,
            year = excluded.year,
            country = excluded.country,
            genres = excluded.genres,
            status = excluded.status,
            total_eps = excluded.total_eps,
            rating = excluded.rating,
            poster_url = excluded.poster_url,
            description = excluded.description,
            scraped_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')`,
    args: [
      s.slug, s.title, s.year, s.country, genresJson,
      s.status, s.total_eps, s.rating, s.poster_url, s.description,
    ],
  });

  const result = await client.execute({
    sql: "SELECT id FROM series WHERE slug = ?",
    args: [s.slug],
  });
  return Number(result.rows[0].id);
}

export async function getSeriesBySlug(slug: string): Promise<Series | null> {
  const client = getClient();
  const result = await client.execute({
    sql: "SELECT * FROM series WHERE slug = ?",
    args: [slug],
  });
  if (result.rows.length === 0) return null;
  return result.rows[0] as unknown as Series;
}

export async function listSeries(): Promise<Series[]> {
  const client = getClient();
  const result = await client.execute(
    "SELECT * FROM series ORDER BY scraped_at DESC"
  );
  return result.rows as unknown as Series[];
}

// ── Episodes ──────────────────────────────────────────────────────────────────

export async function upsertEpisode(
  seriesId: number,
  ep: ScrapedEpisode
): Promise<number> {
  const client = getClient();

  await client.execute({
    sql: `INSERT INTO episodes (series_id, season, episode, title, slug, page_url)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(slug) DO UPDATE SET
            title = excluded.title,
            page_url = excluded.page_url,
            scraped_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')`,
    args: [seriesId, ep.season, ep.episode, ep.title, ep.slug, ep.pageUrl],
  });

  const result = await client.execute({
    sql: "SELECT id FROM episodes WHERE slug = ?",
    args: [ep.slug],
  });
  return Number(result.rows[0].id);
}

export async function getEpisodesBySeries(seriesId: number): Promise<Episode[]> {
  const client = getClient();
  const result = await client.execute({
    sql: "SELECT * FROM episodes WHERE series_id = ? ORDER BY season, episode",
    args: [seriesId],
  });
  return result.rows as unknown as Episode[];
}

// ── Player URLs ───────────────────────────────────────────────────────────────

export async function upsertPlayer(
  episodeId: number,
  provider: string,
  iframeUrl: string
): Promise<void> {
  const client = getClient();
  await client.execute({
    sql: `INSERT INTO player_urls (episode_id, provider, iframe_url)
          VALUES (?, ?, ?)
          ON CONFLICT(episode_id, provider) DO UPDATE SET
            iframe_url = excluded.iframe_url,
            scraped_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')`,
    args: [episodeId, provider, iframeUrl],
  });
}

export async function getPlayersByEpisode(episodeId: number): Promise<PlayerUrl[]> {
  const client = getClient();
  const result = await client.execute({
    sql: "SELECT * FROM player_urls WHERE episode_id = ? ORDER BY provider",
    args: [episodeId],
  });
  return result.rows as unknown as PlayerUrl[];
}
