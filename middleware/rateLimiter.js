const { sendError } = require("../utils/response");

function getClientKey(req, keyPrefix) {
  if (req.user && req.user.id) {
    return `${keyPrefix}:user:${req.user.id}`;
  }

  const forwarded = req.headers && req.headers["x-forwarded-for"];
  const ip =
    (typeof forwarded === "string" && forwarded.split(",")[0].trim()) ||
    req.ip ||
    (req.socket && req.socket.remoteAddress) ||
    "unknown";

  return `${keyPrefix}:ip:${ip}`;
}

function createRateLimiter({
  windowMs = 60 * 1000,
  max = 120,
  keyPrefix = "api",
  message = "Terlalu banyak permintaan. Silakan coba lagi beberapa saat lagi."
} = {}) {
  const buckets = new Map();

  const cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets.entries()) {
      if (entry.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, Math.max(windowMs, 30 * 1000));

  if (typeof cleanupInterval.unref === "function") {
    cleanupInterval.unref();
  }

  return function rateLimitMiddleware(req, res, next) {
    const now = Date.now();
    const key = getClientKey(req, keyPrefix);
    let entry = buckets.get(key);

    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }

    entry.count += 1;

    const remaining = Math.max(0, max - entry.count);
    const resetSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    res.setHeader("RateLimit-Limit", String(max));
    res.setHeader("RateLimit-Remaining", String(remaining));
    res.setHeader("RateLimit-Reset", String(resetSeconds));

    if (entry.count > max) {
      res.setHeader("Retry-After", String(resetSeconds));
      return sendError(res, 429, message);
    }

    return next();
  };
}

const apiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 120,
  keyPrefix: "api",
  message: "Batas permintaan API tercapai (120 req/menit). Silakan coba sebentar lagi."
});

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  keyPrefix: "auth",
  message: "Terlalu banyak percobaan autentikasi. Coba lagi dalam 15 menit."
});

const aiLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: 20,
  keyPrefix: "ai",
  message: "Batas permintaan AI Groq tercapai. Tunggu beberapa menit sebelum mencoba lagi."
});

module.exports = {
  createRateLimiter,
  apiLimiter,
  authLimiter,
  aiLimiter
};
