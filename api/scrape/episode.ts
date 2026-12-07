import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  getSeriesBySlug,
  upsertEpisode,
  upsertPlayer,
  runMigrations,
} from "../../lib/db";
import { scrapeEpisode } from "../../lib/scraper";

// Derive series slug dari episode slug
// "royal-betrothal-season-1-episode-5-2026" → "royal-betrothal-2026"
function deriveSeriesSlug(episodeSlug: string): string {
  return episodeSlug.replace(/-season-\d+-episode-\d+/i, "");
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { url } = req.body ?? {};
  if (!url || typeof url !== "string") {
    return res.status(400).json({ error: "Body harus berisi { url: string }" });
  }

  try {
    await runMigrations();
    const scraped = await scrapeEpisode(url);
    const seriesSlug = deriveSeriesSlug(scraped.slug);

    const series = await getSeriesBySlug(seriesSlug);
    if (!series) {
      return res.status(404).json({
        error: `Series '${seriesSlug}' belum ada di DB. Jalankan /api/scrape/series dulu.`,
      });
    }

    const epId = await upsertEpisode(series.id, scraped);
    let savedPlayers = 0;

    for (const player of scraped.players) {
      await upsertPlayer(epId, player.provider, player.iframeUrl);
      savedPlayers++;
    }

    return res.status(200).json({
      episode_id: epId,
      slug: scraped.slug,
      players_saved: savedPlayers,
    });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
}
