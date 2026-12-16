import { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { failure } from "../lib/http";

export function notFound(_req: Request, res: Response) {
  return failure(res, "Endpoint not found.", 404, "NOT_FOUND");
}
export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (error instanceof ZodError) return res.status(422).json({ success: false, message: "Please check the submitted fields.", code: "VALIDATION_ERROR", errors: error.flatten().fieldErrors });
  const t = (error as { type?: string })?.type;
  if (t === "entity.parse.failed") return failure(res, "The request body is not valid JSON.", 400, "INVALID_JSON");
  if (t === "entity.too.large") return failure(res, "The request is too large.", 413, "PAYLOAD_TOO_LARGE");
  const e = error as { code?: string; statusCode?: number; errorCode?: string; message?: string };
  if (e?.code === "P2002") return failure(res, "That record already exists.", 409, "DUPLICATE_RECORD");
  if (typeof e?.statusCode === "number" && e.statusCode >= 400 && e.statusCode < 500 && e.message) return failure(res, e.message, e.statusCode, e.errorCode ?? "REQUEST_REJECTED");
  console.error(error);
  return failure(res, "Something went wrong. Please try again.", 500, "INTERNAL_ERROR");
}
