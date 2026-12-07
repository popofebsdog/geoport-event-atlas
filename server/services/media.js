export function findDocument(db, id) {
  return db.prepare("SELECT url FROM events WHERE id=?").bind(id).first();
}
export function findPhoto(db, id) {
  return db.prepare("SELECT mime,data FROM photos WHERE id=?").bind(id).first();
}
