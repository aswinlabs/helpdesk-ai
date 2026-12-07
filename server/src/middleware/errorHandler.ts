import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { AppError } from "../lib/AppError.js";

function getBodyParser4xxStatus(err: unknown): number | null {
  if (typeof err !== "object" || err === null) return null;
  const record = err as { status?: unknown; statusCode?: unknown; type?: unknown; code?: unknown };
  const status = typeof record.statusCode === "number" ? record.statusCode : record.status;
  if (typeof status === "number" && status >= 400 && status < 500 && "type" in record) {
    return status;
  }
  if (typeof record.code === "string" && record.code.startsWith("Z_")) {
    return 400;
  }
  return null;
}

/** Uniform JSON error handler that never leaks stack traces or secrets. */
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: { code: err.code, message: err.message },
    });
    return;
  }

  if (err instanceof ZodError) {
    const firstIssue = err.issues[0];
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: firstIssue?.message ?? "Invalid request payload",
      },
    });
    return;
  }

  const parserStatus = getBodyParser4xxStatus(err);
  if (parserStatus !== null) {
    const code = parserStatus === 413 ? "PAYLOAD_TOO_LARGE" : "INVALID_REQUEST";
    const message = parserStatus === 413 ? "Request body is too large" : "Invalid or unsupported request body";
    res.status(parserStatus).json({ error: { code, message } });
    return;
  }

  console.error("Unhandled server error:", err instanceof Error ? err.message : "Unknown error");
  res.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "Something went wrong" },
  });
};
