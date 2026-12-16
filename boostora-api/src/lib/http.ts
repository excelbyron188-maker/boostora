import { Response } from "express";

export function success<T>(res: Response, data: T, message = "OK", status = 200) {
  return res.status(status).json({ success: true, message, data });
}
export function failure(res: Response, message: string, status = 400, code = "BAD_REQUEST") {
  return res.status(status).json({ success: false, message, code });
}
