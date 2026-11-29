import path from "node:path";
import express, { type Express, type Router } from "express";
import compression from "compression";
import pinoHttp from "pino-http";
import { ZodError } from "zod";
import { responseCache } from "./lib/responseCache";
import { createApiRateLimit } from "./lib/rateLimit";
import { QueryTimeoutError } from "./lib/salesDb";
import { TRUSTED_PROXIES, visitorIp } from "./lib/visitorIp";
import { logger } from "./lib/logger";
import { loadPage, umamiTag } from "./lib/umami";
import { previewTags, siteUrl } from "./lib/pageMeta";
import { edgeCache } from "./lib/edgeCache";

/** Builds the server around the API routes. The routes are passed in so that tests can build it without the Sales file. */
export function createApp(router: Router, env: NodeJS.ProcessEnv = process.env): Express {
  const app: Express = express();
  app.set("trust proxy", TRUSTED_PROXIES);
  // The response does not need to name the framework.
  app.disable("x-powered-by");
  const site = siteUrl(env);
  const edge = edgeCache(env, site.url ? new URL(site.url).host : "");
  app.locals["edgeCache"] = edge;

  // The DVF reuse conditions forbid indexing by search engines (docs/adr/0006-public-site-limits.md). robots.txt lets
  // preview bots read the page, so this header and the robots meta tag do the blocking, on every response.
  app.use((_req, res, next) => {
    res.set("X-Robots-Tag", "noindex, nofollow");
    // No other site may show these pages in a frame.
    res.set("Content-Security-Policy", "frame-ancestors 'none'");
    res.set("X-Frame-Options", "DENY");
    // A browser must use the declared type and never guess one, for example run a JSON answer as a script.
    res.set("X-Content-Type-Options", "nosniff");
    // Cloudflare alone reads this header, and only on the paths its cache rules name. Browsers keep following Cache-Control.
    // It goes on a 200 only, set when the headers are written: Cloudflare must never keep an error, a rate limit
    // answer or a redirect for a day.
    if (edge.header) {
      const writeHead = res.writeHead;
      res.writeHead = function (this: express.Response, ...args: unknown[]) {
        const status = typeof args[0] === "number" ? args[0] : res.statusCode;
        if (status === 200) res.setHeader("Cloudflare-CDN-Cache-Control", edge.header);
        return (writeHead as (...a: unknown[]) => express.Response).apply(this, args);
      } as typeof res.writeHead;
    }
    next();
  });

  app.use(
    pinoHttp({
      logger,
      serializers: {
        req(req) {
          return {
            id: req.id,
            method: req.method,
            url: req.url?.split("?")[0],
          };
        },
        res(res) {
          return {
            statusCode: res.statusCode,
          };
        },
      },
    }),
  );
  app.use(compression());

  app.use("/api", visitorIp, createApiRateLimit(), responseCache, router);
  // An unknown API path answers in JSON, like the rest of the API, and never falls through to the page.
  app.use("/api", (_req, res) => { res.status(404).json({ error: "Not found" }); });

  // Optional: serve the built dashboard from this server (used for self-hosting).
  // Set STATIC_DIR to the folder that contains index.html.
  const staticDir = env["STATIC_DIR"];
  if (staticDir) {
    const root = path.resolve(staticDir);
    // The page is read once, with the analytics tag when Umami is configured (lib/umami.ts) and the link preview tags
    // when SITE_URL is set (lib/pageMeta.ts).
    const umami = umamiTag(env);
    if (umami.warning) logger.warn(umami.warning);
    if (site.warning) logger.warn(site.warning);
    const { page, error } = loadPage(path.join(root, "index.html"), umami.tag + previewTags(site.url));
    if (error) logger.error(error);
    const sendPage = (_req: express.Request, res: express.Response) => {
      if (page === null) { res.status(404).end(); return; }
      res.set("Cache-Control", "no-cache").type("html").send(page);
    };
    // Any spelling of index.html, such as /%69ndex.html, gets the page with its tags and never the raw file.
    app.use((req, res, next) => {
      let file: string;
      try { file = path.posix.normalize(decodeURIComponent(req.path)); } catch { next(); return; }
      if (file.replace(/^\/+/, "").toLowerCase() === "index.html") sendPage(req, res);
      else next();
    });
    app.use(express.static(root, { index: false, maxAge: "1h" }));
    // The page answers every path the dashboard can open. A missing file, such as /favicon.ico (the page links
    // favicon.svg), has an extension and gets a plain 404, not the page.
    app.get(/^\/(?!api\/).*/, (req, res, next) => (path.posix.extname(req.path) ? next() : sendPage(req, res)));
  }

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      if (err instanceof QueryTimeoutError) {
        req.log.warn({ err }, "Query timed out");
        res.status(503).json({ error: "The query took too long. Please try again." });
        return;
      }
      if (err instanceof ZodError) {
        res.status(400).json({ error: "Invalid request", issues: err.issues });
        return;
      }
      req.log.error({ err }, "Unhandled error");
      res.status(500).json({ error: "Internal server error" });
    },
  );

  return app;
}
