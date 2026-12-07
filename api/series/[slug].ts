import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  getSeriesBySlug,
  getEpisodesBySeries,
  getPlayersByEpisode,
  runMigrations,
} from "../../lib/db";
import type { EpisodeWithPlayers, SeriesDetail } from "../../lib/types";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { slug } = req.query;
  if (!slug || typeof slug !== "string") {
    return res.status(400).json({ error: "Missing slug" });
  }

  try {
    await runMigrations();

    const series = await getSeriesBySlug(slug);
    if (!series) {
      return res.status(404).json({ error: `Series '${slug}' not found` });
    }

    const episodes = await getEpisodesBySeries(series.id);

    const episodesWithPlayers: EpisodeWithPlayers[] = await Promise.all(
      episodes.map(async (episode) => ({
        episode,
        players: await getPlayersByEpisode(episode.id),
      }))
    );

    const data: SeriesDetail = { series, episodes: episodesWithPlayers };
    return res.status(200).json({ data });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
}
