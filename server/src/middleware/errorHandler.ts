import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { AppError } from "../lib/AppError.js";

function getBodyParser4xxStatus(err: unknown): number | null {
  if (typeof err !== "object" || err === null) return null;
  const record = err as { status?: unknown; statusCode?: unknown; type?: unknown };
  const status = typeof record.statusCode === "number" ? record.statusCode : record.status;
  if (typeof status === "number" && status >= 400 && status < 500 && "type" in record) {
    return status;
  }
  return null;
}

/** Uniform JSON error handler that never leaks stack traces or secrets. */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: { code: err.code, message: err.message },
    });
    return;
  }

  if (err instanceof ZodError) {
    const firstIssue = err.issues[0];
    const message =
      firstIssue?.code === "unrecognized_keys"
        ? "Unexpected field in request body"
        : (firstIssue?.message ?? "Invalid request payload");
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message,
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

  // Thrown by the router when a path parameter has invalid percent-encoding.
  if (err instanceof URIError) {
    res.status(400).json({ error: { code: "INVALID_REQUEST", message: "Invalid request URL" } });
    return;
  }

  const errObj = typeof err === "object" && err !== null ? (err as Record<string, unknown>) : null;
  console.error("Unhandled server error:", {
    name: err instanceof Error ? err.name : "UnknownError",
    ...(errObj && (typeof errObj.code === "string" || typeof errObj.code === "number")
      ? { code: errObj.code }
      : {}),
    ...(errObj && typeof errObj.status === "number" ? { status: errObj.status } : {}),
    path: req.path,
    method: req.method,
  });
  res.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "Something went wrong" },
  });
};
