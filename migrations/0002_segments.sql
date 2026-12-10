-- One translated segment, shared by every post whose segment has the same text.
CREATE TABLE IF NOT EXISTS segment_translations (
  lang TEXT NOT NULL,
  hash TEXT NOT NULL,
  text TEXT NOT NULL,
  model TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (lang, hash)
);

-- The translation of one version of a post into one language while it runs, and how it ended.
CREATE TABLE IF NOT EXISTS translation_jobs (
  slug TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  lang TEXT NOT NULL,
  status TEXT NOT NULL,
  error_message TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (slug, content_hash, lang)
);
