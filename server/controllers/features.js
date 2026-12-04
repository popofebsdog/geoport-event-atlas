import {
  readAnnotations,
  normalizeAnnotationUpdate,
} from "../../shared/annotations.js";
import { InputError } from "../validation.js";
import { readJSON, pageOffset } from "../middleware/body.js";
import {
  requireAdmin,
  requireSubmissionOrigin,
  requireChallenge,
} from "../middleware/auth.js";
import { projectExists } from "../services/projects.js";
import * as features from "../services/features.js";
export async function list({ env, url, json, params }) {
  return json(
    await features.listFeatures(env.DB, params.projectId, pageOffset(url)),
  );
}
export async function create(context) {
  requireAdmin(context);
  requireSubmissionOrigin(context);
  const body = await readJSON(context.request, 512000);
  let fields;
  try {
    fields = readAnnotations(body.geojson);
  } catch (error) {
    throw new InputError(error.message);
  }
  if (!(await projectExists(context.env.DB, context.params.projectId)))
    return context.json({ error: "地區不存在" }, 404);
  await requireChallenge(body.token, context);
  return context.json(
    await features.createFeatures(
      context.env.DB,
      context.params.projectId,
      fields,
    ),
    201,
  );
}
export async function update(context) {
  requireAdmin(context);
  const body = await readJSON(context.request, 24000);
  const existing = await features.findFeature(
    context.env.DB,
    context.params.id,
  );
  if (!existing)
    return context.json({ error: "標註已不存在，請重新整理" }, 404);
  let fields;
  try {
    fields = normalizeAnnotationUpdate(body, existing);
  } catch (error) {
    throw new InputError(error.message);
  }
  const row = await features.updateFeature(
    context.env.DB,
    context.params.id,
    existing,
    fields,
  );
  return row
    ? context.json(row)
    : context.json({ error: "標註已不存在，請重新整理" }, 404);
}
export async function remove(context) {
  requireAdmin(context);
  return context.json({
    deleted: await features.deleteFeature(context.env.DB, context.params.id),
  });
}
