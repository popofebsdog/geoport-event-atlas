import * as system from "../controllers/system.js";
import * as projects from "../controllers/projects.js";
import * as events from "../controllers/events.js";
import * as features from "../controllers/features.js";
import * as media from "../controllers/media.js";
import * as geology from "../controllers/geology.js";
function route(method, path, handler) {
  const paramNames = [];
  const expression = path.replace(/:([A-Za-z]+)/g, (_, name) => {
    paramNames.push(name);
    return "([a-zA-Z0-9-]{1,64})";
  });
  return {
    method,
    path,
    handler,
    paramNames,
    pattern: new RegExp("^/api" + expression + "$"),
  };
}
export const apiRoutes = [
  route("GET", "/health", system.health),
  route("POST", "/admin/verify", system.verify),
  route("GET", "/geology/legend", system.legend),
  route("GET", "/geology/cleavage", geology.cleavage),
  route("GET", "/projects", projects.list),
  route("POST", "/projects", projects.create),
  route("PUT", "/projects/:id", projects.update),
  route("DELETE", "/projects/:id", projects.remove),
  route("GET", "/projects/:projectId/events", events.list),
  route("POST", "/projects/:projectId/events", events.create),
  route("PUT", "/events/:id", events.update),
  route("DELETE", "/events/:id", events.remove),
  route("GET", "/projects/:projectId/features", features.list),
  route("POST", "/projects/:projectId/features", features.create),
  route("PUT", "/features/:id", features.update),
  route("DELETE", "/features/:id", features.remove),
  route("GET", "/events/:id/media", media.inspect),
  route("GET", "/events/:id/pdf", media.pdf),
  route("GET", "/photos/:id", media.photo),
];
export function matchRoute(route, method, pathname) {
  if (route.method !== method) return null;
  const match = route.pattern.exec(pathname);
  return match
    ? Object.fromEntries(
        route.paramNames.map((name, index) => [name, match[index + 1]]),
      )
    : null;
}
