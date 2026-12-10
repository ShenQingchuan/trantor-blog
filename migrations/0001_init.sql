CREATE TABLE IF NOT EXISTS translations (
  slug TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  lang TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'translating',
  title TEXT,
  markdown TEXT,
  html TEXT,
  model TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (slug, content_hash, lang)
);

CREATE INDEX IF NOT EXISTS idx_translations_slug_hash
  ON translations (slug, content_hash);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL
);
