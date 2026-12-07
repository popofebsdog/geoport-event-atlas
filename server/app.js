import { apiRoutes, matchRoute } from "./routes/api.js";
import {
  createContext,
  requestPolicy,
  runController,
} from "./middleware/context.js";

// Fetch entry for Cloudflare; Express uses the same manifest and controllers.
export default {
  async fetch(request, env) {
    const context = createContext(request, env),
      policy = requestPolicy(context);
    if (policy) return policy;
    for (const route of apiRoutes) {
      const params = matchRoute(route, request.method, context.url.pathname);
      if (params) {
        context.params = params;
        return runController(context, route.handler);
      }
    }
    return context.json({ error: "找不到此 API" }, 404);
  },
};
