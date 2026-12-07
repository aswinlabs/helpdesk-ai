import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { AppError } from "../lib/AppError.js";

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

  if (typeof err === "object" && err !== null && "type" in err && (err as { type?: unknown }).type === "entity.too.large") {
    res.status(413).json({
      error: { code: "PAYLOAD_TOO_LARGE", message: "Request body is too large" },
    });
    return;
  }

  if (err instanceof SyntaxError && "status" in err && (err as { status?: number }).status === 400) {
    res.status(400).json({
      error: { code: "INVALID_JSON", message: "Malformed JSON request body" },
    });
    return;
  }

  if (typeof err === "object" && err !== null && "code" in err && (err as { code?: unknown }).code === 11000) {
    res.status(409).json({
      error: { code: "CONFLICT", message: "Resource already exists" },
    });
    return;
  }

  console.error("Unhandled server error:", err instanceof Error ? err.message : "Unknown error");
  res.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "Something went wrong" },
  });
};
