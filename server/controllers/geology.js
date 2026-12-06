import { cleavageFeatures } from "../cleavage.js";

export async function cleavage({ json, url, env }) {
  return json(await cleavageFeatures(url.searchParams, env.PUBLIC_FETCH));
}
