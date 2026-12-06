import { photoStatements, eventSelect, eventRow } from "../photos.js";
export async function listEvents(db, projectId, offset) {
  const { results } = await db
    .prepare(
      eventSelect +
        " WHERE project_id = ? ORDER BY occurred_at DESC, id LIMIT 101 OFFSET ?",
    )
    .bind(projectId, offset)
    .all();
  return {
    items: results.slice(0, 100).map(eventRow),
    next: results.length > 100 ? offset + 100 : null,
  };
}
export function findEvent(db, id) {
  return db.prepare("SELECT * FROM events WHERE id=?").bind(id).first();
}
export async function createEvent(db, projectId, fields, photos) {
  const id = crypto.randomUUID(),
    now = new Date().toISOString();
  const insert = db
    .prepare(
      "INSERT INTO events (id,project_id,title,description,occurred_at,url,created_at,lat,lng,category,source,updated_at,record_kind,date_precision) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    )
    .bind(
      id,
      projectId,
      fields.title,
      fields.description,
      fields.occurred_at ?? "",
      fields.url,
      now,
      fields.lat,
      fields.lng,
      fields.category,
      fields.source,
      now,
      fields.record_kind,
      fields.date_precision,
    );
  await db.batch([insert, ...(await photoStatements(db, id, photos))]);
  return {
    id,
    ...fields,
    project_id: projectId,
    photos: (photos || []).map((photo) => photo.id),
    photo_media: (photos || []).map(({ id, mime }) => ({ id, mime })),
    updated_at: now,
    created_at: now,
  };
}
export async function updateEvent(db, id, fields, provided, photos) {
  const photoOps = await photoStatements(db, id, photos);
  const update = db
    .prepare(
      "UPDATE events SET title=?, description=?, occurred_at=?, url=?, lat=CASE WHEN ? THEN ? ELSE lat END, lng=CASE WHEN ? THEN ? ELSE lng END, category=CASE WHEN ? THEN ? ELSE category END, source=CASE WHEN ? THEN ? ELSE source END, record_kind=?, date_precision=?, updated_at=? WHERE id=?",
    )
    .bind(
      fields.title,
      fields.description,
      fields.occurred_at ?? "",
      fields.url,
      provided.lat ? 1 : 0,
      fields.lat,
      provided.lng ? 1 : 0,
      fields.lng,
      provided.category ? 1 : 0,
      fields.category,
      provided.source ? 1 : 0,
      fields.source,
      fields.record_kind,
      fields.date_precision,
      new Date().toISOString(),
      id,
    );
  const [result] = await db.batch([update, ...photoOps]);
  if (!result.meta.changes) return null;
  return eventRow(
    await db
      .prepare(eventSelect + " WHERE events.id=?")
      .bind(id)
      .first(),
  );
}
export async function deleteEvent(db, id) {
  const result = await db
    .prepare("DELETE FROM events WHERE id = ?")
    .bind(id)
    .run();
  return result.meta.changes > 0;
}
