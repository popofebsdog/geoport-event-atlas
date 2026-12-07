import { validateProject } from "../validation.js";
import { readJSON, pageOffset } from "../middleware/body.js";
import {
  requireAdmin,
  requireSubmissionOrigin,
  requireChallenge,
} from "../middleware/auth.js";
import * as projects from "../services/projects.js";
export async function list({ env, url, json }) {
  return json(await projects.listProjects(env.DB, pageOffset(url)));
}
export async function create(context) {
  requireAdmin(context);
  requireSubmissionOrigin(context);
  const body = await readJSON(context.request, 24000),
    fields = validateProject(body);
  await requireChallenge(body.token, context);
  return context.json(
    await projects.createProject(context.env.DB, fields),
    201,
  );
}
export async function update(context) {
  requireAdmin(context);
  const body = await readJSON(context.request, 24000),
    fields = validateProject(body);
  const row = await projects.updateProject(
    context.env.DB,
    context.params.id,
    fields,
    body.kind !== undefined,
  );
  return row
    ? context.json(row)
    : context.json({ error: "紀錄已不存在，請重新整理" }, 404);
}
export async function remove(context) {
  requireAdmin(context);
  return context.json({
    deleted: await projects.deleteProject(context.env.DB, context.params.id),
  });
}
