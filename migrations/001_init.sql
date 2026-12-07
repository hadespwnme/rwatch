CREATE TABLE IF NOT EXISTS series (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    slug        TEXT NOT NULL UNIQUE,
    title       TEXT NOT NULL,
    year        INTEGER,
    country     TEXT,
    genres      TEXT,
    status      TEXT,
    total_eps   INTEGER,
    rating      REAL,
    poster_url  TEXT,
    description TEXT,
    scraped_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS episodes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    series_id   INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
    season      INTEGER NOT NULL DEFAULT 1,
    episode     INTEGER NOT NULL,
    title       TEXT,
    slug        TEXT NOT NULL UNIQUE,
    page_url    TEXT NOT NULL,
    scraped_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    UNIQUE(series_id, season, episode)
);

CREATE TABLE IF NOT EXISTS player_urls (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    episode_id  INTEGER NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
    provider    TEXT NOT NULL,
    iframe_url  TEXT NOT NULL,
    scraped_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    UNIQUE(episode_id, provider)
);

CREATE INDEX IF NOT EXISTS idx_episodes_series_id ON episodes(series_id);
CREATE INDEX IF NOT EXISTS idx_player_urls_episode_id ON player_urls(episode_id);
