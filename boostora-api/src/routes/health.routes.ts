import { Router } from "express";
import { success } from "../lib/http";
import { prisma } from "../lib/prisma";

export const healthRouter = Router();
healthRouter.get("/", (_req, res) => success(res, { service: "boostora-api", status: "ok", timestamp: new Date().toISOString() }));
healthRouter.get("/database", async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  return success(res, { database: "connected" });
});
