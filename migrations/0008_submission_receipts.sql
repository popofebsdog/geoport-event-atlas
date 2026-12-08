CREATE TABLE submission_receipts (
 id TEXT PRIMARY KEY,
 method TEXT NOT NULL CHECK(method IN ('POST','PUT')),
 target TEXT NOT NULL,
 fingerprint TEXT NOT NULL,
 event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
 status INTEGER NOT NULL CHECK(status IN (200,201)),
 response TEXT NOT NULL
);
CREATE INDEX submission_receipts_event ON submission_receipts(event_id);
