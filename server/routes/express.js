import { Router } from "express";
import { apiRoutes, matchRoute } from "./api.js";
import { createContext, runController } from "../middleware/context.js";
import { toWebRequest, sendWebResponse } from "../adapters/node-http.js";

export function createApiRouter(env, canonical) {
  const router = Router({ caseSensitive: true, strict: true });
  // Reject non-contract paths before Express decodes params or aliases HEAD to GET.
  router.use(async (request, response, next) => {
    const context = createContext(
      toWebRequest(request, canonical, response.locals.requestSignal),
      env,
    );
    response.locals.context = context;
    if (
      !apiRoutes.some((route) =>
        matchRoute(route, request.method, context.url.pathname),
      )
    ) {
      await sendWebResponse(
        context.json({ error: "找不到此 API" }, 404),
        request,
        response,
      );
      return;
    }
    next();
  });
  for (const route of apiRoutes) {
    router[route.method.toLowerCase()](
      route.path,
      async (request, response, next) => {
        const context = response.locals.context;
        const params = matchRoute(route, request.method, context.url.pathname);
        if (!params) return next();
        context.params = params;
        await sendWebResponse(
          await runController(context, route.handler),
          request,
          response,
        );
      },
    );
  }
  return router;
}
