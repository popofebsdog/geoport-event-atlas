ALTER TABLE events ADD COLUMN record_kind TEXT CHECK(record_kind IS NULL OR record_kind IN ('event','survey','simulation','research'));
ALTER TABLE events ADD COLUMN date_precision TEXT NOT NULL DEFAULT 'datetime' CHECK(date_precision IN ('datetime','date','none'));
ALTER TABLE project_features ADD COLUMN event_id TEXT REFERENCES events(id) ON DELETE SET NULL;
ALTER TABLE project_features ADD COLUMN style TEXT NOT NULL DEFAULT '{}';
CREATE INDEX project_features_event ON project_features(event_id);
