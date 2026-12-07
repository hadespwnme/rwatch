import type { VercelRequest, VercelResponse } from "@vercel/node";
import { upsertSeries, runMigrations } from "../../lib/db";
import { scrapeSeries } from "../../lib/scraper";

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
    const scraped = await scrapeSeries(url);
    const seriesId = await upsertSeries(scraped);

    return res.status(200).json({
      series_id: seriesId,
      slug: scraped.slug,
      episodes_found: scraped.episodeLinks.length,
    });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
}
