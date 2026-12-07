import type { VercelRequest, VercelResponse } from "@vercel/node";
import { upsertSeries, upsertEpisode, upsertPlayer, runMigrations } from "../../lib/db";
import { scrapeFullSeries } from "../../lib/scraper";

// Vercel free tier timeout: 10 detik per function.
// Scraping 32 episode bisa > 10 detik, jadi route ini cocok dijalankan
// dari lingkungan lokal atau Vercel Pro.
// Untuk Vercel free, gunakan /api/scrape/episode satu per satu.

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
    const { series, episodes } = await scrapeFullSeries(url);
    const seriesId = await upsertSeries(series);

    let savedEps = 0;
    let savedPlayers = 0;

    for (const ep of episodes) {
      try {
        const epId = await upsertEpisode(seriesId, ep);
        savedEps++;
        for (const player of ep.players) {
          await upsertPlayer(epId, player.provider, player.iframeUrl);
          savedPlayers++;
        }
      } catch (err) {
        console.error(`Failed to save episode ${ep.slug}:`, err);
      }
    }

    return res.status(200).json({
      series_id: seriesId,
      slug: series.slug,
      episodes_saved: savedEps,
      players_saved: savedPlayers,
    });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
}
