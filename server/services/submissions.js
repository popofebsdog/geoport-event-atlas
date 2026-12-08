import { validateSubmissionId } from "../validation.js";
import { HttpError } from "../middleware/context.js";

// Only accepted event input affects an operation's identity. Keeping raw values
// preserves omitted/null/empty distinctions and the order of attachments.
const eventInputs = ["title", "description", "media_description", "occurred_at", "date_precision",
  "record_kind", "category", "source", "url", "lat", "lng", "photos"];
export async function submissionIdentity(body, method, target) {
  if (!Object.hasOwn(body, "submission_id")) return null;
  const id = validateSubmissionId(body.submission_id);
  const payload = JSON.stringify(eventInputs.filter(key => Object.hasOwn(body, key)).map(key => [key, body[key]]));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
  const fingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  return { id, method, target, fingerprint };
}

export async function replaySubmission(db, submission) {
  if (!submission) return null;
  const row = await db.prepare("SELECT * FROM submission_receipts WHERE id=?").bind(submission.id).first();
  if (!row) return null;
  if (row.method !== submission.method || row.target !== submission.target || row.fingerprint !== submission.fingerprint)
    throw new HttpError("這次保存的內容已變更，請先確認原保存結果", 409);
  if (row.event_id === null)
    throw new HttpError("原紀錄已刪除，不能重新執行這次保存", 410);
  return { item: JSON.parse(row.response), status: row.status };
}

// Capture the public response inside the same transaction, after photos and
// CASE-preserved fields are written. A read after commit could see a later edit.
const responseSQL = `json_object(
 'id',events.id,'project_id',events.project_id,'title',events.title,
 'description',events.description,'media_description',events.media_description,
 'occurred_at',CASE WHEN events.date_precision='none' THEN NULL ELSE events.occurred_at END,
 'date_precision',events.date_precision,'record_kind',events.record_kind,
 'url',events.url,'lat',events.lat,'lng',events.lng,'category',events.category,
 'source',events.source,'created_at',events.created_at,'updated_at',events.updated_at,
 'photos',json((SELECT json_group_array(id) FROM photos WHERE event_id=events.id)),
 'photo_media',json((SELECT json_group_array(json_object('id',id,'mime',mime)) FROM photos WHERE event_id=events.id))
)`;

export async function eventBatch(db, statements, submission, eventId, status) {
  if (!submission) return { results: await db.batch(statements), replay: null };
  const receipt = db.prepare(`INSERT INTO submission_receipts(id,method,target,fingerprint,event_id,status,response)
    SELECT ?,?,?,?,events.id,?,${responseSQL} FROM events WHERE events.id=?`)
    .bind(submission.id, submission.method, submission.target, submission.fingerprint, status, eventId);
  let results;
  try {
    results = await db.batch([...statements, receipt]);
  } catch (error) {
    // A competing batch may have committed this UUID. Its UNIQUE constraint
    // rolls this entire batch back, including any newly generated photo IDs.
    const replay = await replaySubmission(db, submission);
    if (replay) return { results: null, replay };
    throw error;
  }
  return { results, replay: await replaySubmission(db, submission) };
}
