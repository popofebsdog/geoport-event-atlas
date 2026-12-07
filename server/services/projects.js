export async function listProjects(db, offset) {
  const { results } = await db
    .prepare(
      "SELECT * FROM projects ORDER BY created_at, id LIMIT 101 OFFSET ?",
    )
    .bind(offset)
    .all();
  return {
    items: results.slice(0, 100),
    next: results.length > 100 ? offset + 100 : null,
  };
}
export async function projectExists(db, id) {
  return !!(await db
    .prepare("SELECT id FROM projects WHERE id = ?")
    .bind(id)
    .first());
}
export async function createProject(db, fields) {
  const id = crypto.randomUUID(),
    created_at = new Date().toISOString();
  await db
    .prepare(
      "INSERT INTO projects (id,name,lat,lng,created_at,kind) VALUES (?,?,?,?,?,?)",
    )
    .bind(id, fields.name, fields.lat, fields.lng, created_at, fields.kind)
    .run();
  return { id, ...fields, created_at };
}
export async function updateProject(db, id, fields, kindProvided) {
  const result = await db
    .prepare(
      "UPDATE projects SET name=?, lat=?, lng=?, kind=CASE WHEN ? THEN ? ELSE kind END WHERE id=?",
    )
    .bind(
      fields.name,
      fields.lat,
      fields.lng,
      kindProvided ? 1 : 0,
      fields.kind,
      id,
    )
    .run();
  if (!result.meta.changes) return null;
  return db.prepare("SELECT * FROM projects WHERE id=?").bind(id).first();
}
export async function deleteProject(db, id) {
  const result = await db
    .prepare("DELETE FROM projects WHERE id = ?")
    .bind(id)
    .run();
  return result.meta.changes > 0;
}
