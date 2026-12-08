import { validateEvent } from "../validation.js";
import { validatePhotos } from "../photos.js";
import { readJSON, pageOffset } from "../middleware/body.js";
import {
  requireAdmin,
  requireSubmissionOrigin,
  requireChallenge,
} from "../middleware/auth.js";
import { projectExists } from "../services/projects.js";
import * as events from "../services/events.js";
import { submissionIdentity, replaySubmission } from "../services/submissions.js";
export async function list({ env, url, json, params }) {
  return json(
    await events.listEvents(env.DB, params.projectId, pageOffset(url)),
  );
}
export async function create(context) {
  requireAdmin(context);
  requireSubmissionOrigin(context);
  const body = await readJSON(context.request, 7050000);
  const submission = await submissionIdentity(body, context.request.method, context.url.pathname);
  const replay = await replaySubmission(context.env.DB, submission);
  if (replay) return context.json(replay.item, replay.status);
  const fields = validateEvent(body),
    photos = validatePhotos(body.photos);
  if (!(await projectExists(context.env.DB, context.params.projectId)))
    return context.json({ error: "地區不存在" }, 404);
  await requireChallenge(body.token, context);
  return context.json(
    await events.createEvent(
      context.env.DB,
      context.params.projectId,
      fields,
      photos,
      submission,
    ),
    201,
  );
}
export async function update(context) {
  requireAdmin(context);
  const body = await readJSON(context.request, 7050000);
  if (Object.hasOwn(body, "submission_id")) requireSubmissionOrigin(context);
  const submission = await submissionIdentity(body, context.request.method, context.url.pathname);
  const replay = await replaySubmission(context.env.DB, submission);
  if (replay) return context.json(replay.item, replay.status);
  const existing = await events.findEvent(context.env.DB, context.params.id);
  if (!existing)
    return context.json({ error: "紀錄已不存在，請重新整理" }, 404);
  const fields = validateEvent(body, existing),
    photos = validatePhotos(body.photos);
  const provided = Object.fromEntries(
    ["lat", "lng", "category", "source", "media_description"].map((key) => [
      key,
      body[key] !== undefined,
    ]),
  );
  const row = await events.updateEvent(
    context.env.DB,
    context.params.id,
    fields,
    provided,
    photos,
    submission,
  );
  return row
    ? context.json(row)
    : context.json({ error: "紀錄已不存在，請重新整理" }, 404);
}
export async function remove(context) {
  requireAdmin(context);
  return context.json({
    deleted: await events.deleteEvent(context.env.DB, context.params.id),
  });
}
