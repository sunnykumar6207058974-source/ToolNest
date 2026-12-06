import { HttpError } from "../utils/validation.js";

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: `Endpoint ${req.method} ${req.originalUrl} was not found.`,
    },
  });
}

export function errorHandler(err, req, res, _next) {
  void _next;

  if (err instanceof HttpError) {
    return res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
  }

  if (err?.type === "entity.too.large") {
    return res.status(413).json({
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message: "Request body exceeds allowed size limit.",
      },
    });
  }

  if (err?.type === "entity.parse.failed" || err instanceof SyntaxError) {
    return res.status(400).json({
      error: {
        code: "INVALID_JSON",
        message: "Malformed JSON request payload.",
      },
    });
  }

  if (
    typeof err?.message === "string" &&
    err.message.includes("UNIQUE constraint failed: users.email")
  ) {
    return res.status(409).json({
      error: {
        code: "EMAIL_IN_USE",
        message: "An account with this email already exists.",
      },
    });
  }

  console.error("Unhandled backend error:", err?.message || err);
  return res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected server error occurred.",
    },
  });
}
