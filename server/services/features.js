import { normalizeAnnotationStyle } from "../../shared/annotations.js";
import { InputError } from "../validation.js";
export function featureRow(row) {
  return {
    ...row,
    geometry: JSON.parse(row.geometry),
    event_id: row.event_id ?? null,
    style: normalizeAnnotationStyle(
      row.style ? JSON.parse(row.style) : undefined,
    ),
  };
}
export async function listFeatures(db, projectId, offset) {
  const { results } = await db
    .prepare(
      "SELECT * FROM project_features WHERE project_id=? ORDER BY created_at,id LIMIT 101 OFFSET ?",
    )
    .bind(projectId, offset)
    .all();
  return {
    items: results.slice(0, 100).map(featureRow),
    next: results.length > 100 ? offset + 100 : null,
  };
}
export async function findFeature(db, id) {
  const row = await db
    .prepare("SELECT * FROM project_features WHERE id=?")
    .bind(id)
    .first();
  return row ? featureRow(row) : null;
}
export async function validateAssociations(db, projectId, fields) {
  for (const eventId of new Set(
    fields.map((field) => field.event_id).filter(Boolean),
  )) {
    const event = await db
      .prepare("SELECT id FROM events WHERE id=? AND project_id=?")
      .bind(eventId, projectId)
      .first();
    if (!event) throw new InputError("關聯紀錄需屬於同一專案");
  }
}
export async function createFeatures(db, projectId, fields) {
  await validateAssociations(db, projectId, fields);
  const created_at = new Date().toISOString();
  const items = fields.map((field) => ({
    id: crypto.randomUUID(),
    project_id: projectId,
    ...field,
    created_at,
  }));
  await db.batch(
    items.map((item) =>
      db
        .prepare(
          "INSERT INTO project_features (id,project_id,name,description,geometry,created_at,event_id,style) VALUES (?,?,?,?,?,?,?,?)",
        )
        .bind(
          item.id,
          item.project_id,
          item.name,
          item.description,
          JSON.stringify(item.geometry),
          created_at,
          item.event_id,
          JSON.stringify(item.style),
        ),
    ),
  );
  return { items };
}
export async function updateFeature(db, id, existing, fields) {
  await validateAssociations(db, existing.project_id, [fields]);
  const result = await db
    .prepare(
      "UPDATE project_features SET name=?,description=?,event_id=?,style=? WHERE id=?",
    )
    .bind(
      fields.name,
      fields.description,
      fields.event_id,
      JSON.stringify(fields.style),
      id,
    )
    .run();
  return result.meta.changes ? findFeature(db, id) : null;
}
export async function deleteFeature(db, id) {
  const result = await db
    .prepare("DELETE FROM project_features WHERE id=?")
    .bind(id)
    .run();
  return result.meta.changes > 0;
}
