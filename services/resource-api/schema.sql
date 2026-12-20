-- Frontend Kit Resource Catalog (Cloudflare D1 / SQLite + FTS5)

CREATE TABLE IF NOT EXISTS resources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  url TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'uncategorized',
  tags TEXT NOT NULL DEFAULT '[]', -- JSON array of lowercase strings
  license TEXT NOT NULL DEFAULT '',
  install_cmd TEXT NOT NULL DEFAULT '',
  overlaps_coss INTEGER NOT NULL DEFAULT 0 CHECK (overlaps_coss IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'inbox' CHECK (status IN ('inbox', 'approved', 'rejected', 'archived')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_resources_status ON resources(status);
CREATE INDEX IF NOT EXISTS idx_resources_category ON resources(category);
CREATE INDEX IF NOT EXISTS idx_resources_overlaps ON resources(overlaps_coss);
CREATE INDEX IF NOT EXISTS idx_resources_created_at ON resources(created_at DESC);

CREATE VIRTUAL TABLE IF NOT EXISTS resources_fts USING fts5(
  title,
  summary,
  category,
  tags,
  url,
  content='resources',
  content_rowid='id',
  tokenize='unicode61'
);

CREATE TRIGGER IF NOT EXISTS resources_ai AFTER INSERT ON resources BEGIN
  INSERT INTO resources_fts(rowid, title, summary, category, tags, url)
  VALUES (new.id, new.title, new.summary, new.category, new.tags, new.url);
END;

CREATE TRIGGER IF NOT EXISTS resources_ad AFTER DELETE ON resources BEGIN
  INSERT INTO resources_fts(resources_fts, rowid, title, summary, category, tags, url)
  VALUES ('delete', old.id, old.title, old.summary, old.category, old.tags, old.url);
END;

CREATE TRIGGER IF NOT EXISTS resources_au AFTER UPDATE ON resources BEGIN
  INSERT INTO resources_fts(resources_fts, rowid, title, summary, category, tags, url)
  VALUES ('delete', old.id, old.title, old.summary, old.category, old.tags, old.url);
  INSERT INTO resources_fts(rowid, title, summary, category, tags, url)
  VALUES (new.id, new.title, new.summary, new.category, new.tags, new.url);
END;
