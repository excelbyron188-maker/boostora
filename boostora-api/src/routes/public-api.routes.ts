import { NextFunction, Request, Response, Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { success } from "../lib/http";
import { rateLimit } from "../lib/rate-limit";
import { authenticateApiKey } from "../middleware/api-key";
import { getFinancialPosition } from "../services/financial";
import { SAFE_ID } from "../lib/api-keys";
import { campaignsRouter } from "./campaigns.routes";

/**
 * Stage 41: the public advertiser API, mounted at /api/v1. Authenticated with an API key, advertiser accounts only.
 *
 *   GET  /balance             check balance                       GET  /service/list     list available services
 *   GET  /order/list          list orders                         GET  /get/order        one order (?id=)
 *   GET  /search/order        search orders (?q=)                 POST /create/post      create an order
 *   POST /update/order        pause, resume, cancel or stop       POST /increase/audience add quantity to an order
 *
 * The order endpoints do not duplicate any logic: after the key is checked and the input validated, the request is handed to
 * the same campaign routes the website uses (server-side pricing, wallet holds, idempotency, refunds, audit). The
 * responses use the same envelope: { success, message, data }.
 */
export const publicApiRouter = Router();
publicApiRouter.use(rateLimit({ name: "public-api-ip", max: 300, windowMs: 60_000 }));
publicApiRouter.use(authenticateApiKey);

const idSchema = z.string().regex(SAFE_ID, "Invalid order id.");

/** Re-points the request at an advertiser campaign route and runs it. Only paths built in this file are ever used. */
function forward(req: Request, res: Response, next: NextFunction, method: "GET" | "POST" | "PATCH", path: string, opts: { query?: Record<string, unknown>; body?: unknown }) {
  req.method = method;
  req.url = path;
  (req as { query: unknown }).query = opts.query ?? {};
  req.body = opts.body ?? {};
  return (campaignsRouter as unknown as (a: Request, b: Response, c: NextFunction) => void)(req, res, next);
}

publicApiRouter.get("/balance", async (req, res) => {
  const p = await getFinancialPosition(req.authUser!.id);
  return success(res, { currency: "NGN", unit: "kobo", availableBalanceKobo: p.availableBalanceKobo, ledgerBalanceKobo: p.ledgerBalanceKobo, reservedKobo: p.reservedKobo });
});

publicApiRouter.get("/service/list", async (_req, res) => {
  const items = await prisma.pricingRule.findMany({ where: { isActive: true }, orderBy: [{ platform: "asc" }, { engagementType: "asc" }], select: { id: true, platform: true, engagementType: true, unitPriceKobo: true, minQuantity: true, maxQuantity: true } });
  return success(res, { currency: "NGN", unit: "kobo", items });
});

publicApiRouter.get("/order/list", (req, res, next) => forward(req, res, next, "GET", "/", { query: req.query }));
publicApiRouter.get("/search/order", (req, res, next) => forward(req, res, next, "GET", "/", { query: { ...req.query, q: String(req.query.q ?? "") } }));

publicApiRouter.get("/get/order", (req, res, next) => {
  const id = idSchema.parse(req.query.id);
  return forward(req, res, next, "GET", `/${id}`, {});
});

publicApiRouter.post("/create/post", (req, res, next) => forward(req, res, next, "POST", "/", { body: req.body }));

publicApiRouter.post("/update/order", (req, res, next) => {
  const { id, action } = z.object({ id: idSchema, action: z.enum(["PAUSE", "RESUME", "CANCEL", "STOP"]) }).parse(req.body);
  return forward(req, res, next, "PATCH", `/${id}/status`, { body: { action } });
});

publicApiRouter.post("/increase/audience", (req, res, next) => {
  const { id, additionalQuantity } = z.object({ id: idSchema, additionalQuantity: z.number().int().min(1).max(1_000_000) }).parse(req.body);
  return forward(req, res, next, "POST", `/${id}/increase`, { body: { additionalQuantity } });
});
