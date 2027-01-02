const crypto = require("crypto");

function requestLogger(req, res, next) {
  const start = process.hrtime.bigint();
  const incomingId =
    typeof req.headers["x-request-id"] === "string" && req.headers["x-request-id"].trim()
      ? req.headers["x-request-id"].trim().slice(0, 128)
      : null;

  req.requestId = incomingId || crypto.randomUUID();
  res.setHeader("X-Request-Id", req.requestId);

  res.on("finish", () => {
    if (process.env.NODE_ENV === "test" && process.env.LOG_REQUESTS !== "true") {
      return;
    }

    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    const entry = {
      level: res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info",
      requestId: req.requestId,
      method: req.method,
      path: req.originalUrl || req.url,
      statusCode: res.statusCode,
      durationMs: Number(durationMs.toFixed(2)),
      userId: req.user ? req.user.id : null,
      timestamp: new Date().toISOString()
    };

    if (process.env.LOG_REQUESTS !== "false") {
      console.log(JSON.stringify(entry));
    }
  });

  return next();
}

module.exports = requestLogger;
