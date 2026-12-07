export interface Series {
  id: number;
  slug: string;
  title: string;
  year: number | null;
  country: string | null;
  genres: string | null; // JSON array string
  status: string | null;
  total_eps: number | null;
  rating: number | null;
  poster_url: string | null;
  description: string | null;
  scraped_at: string;
}

export interface Episode {
  id: number;
  series_id: number;
  season: number;
  episode: number;
  title: string | null;
  slug: string;
  page_url: string;
  scraped_at: string;
}

export interface PlayerUrl {
  id: number;
  episode_id: number;
  provider: string;
  iframe_url: string;
  scraped_at: string;
}

export interface EpisodeWithPlayers {
  episode: Episode;
  players: PlayerUrl[];
}

export interface SeriesDetail {
  series: Series;
  episodes: EpisodeWithPlayers[];
}

// Scraper internal types

export interface ScrapedSeries {
  slug: string;
  title: string;
  year: number | null;
  country: string | null;
  genres: string[];
  status: string | null;
  total_eps: number | null;
  rating: number | null;
  poster_url: string | null;
  description: string | null;
  episodeLinks: EpisodeLink[];
}

export interface EpisodeLink {
  slug: string;
  pageUrl: string;
  season: number;
  episode: number;
}

export interface ScrapedEpisode {
  slug: string;
  pageUrl: string;
  season: number;
  episode: number;
  title: string | null;
  players: ScrapedPlayer[];
}

export interface ScrapedPlayer {
  provider: string;
  iframeUrl: string;
}
