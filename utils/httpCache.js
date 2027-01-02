const crypto = require("crypto");

function computeWeakEtag(payload) {
  const serialized = typeof payload === "string" ? payload : JSON.stringify(payload);
  const hash = crypto.createHash("sha1").update(serialized).digest("hex");
  return `W/"${hash}"`;
}

function sendCachedSuccess(
  req,
  res,
  statusCode,
  message,
  data,
  meta = null,
  { maxAgeSeconds = 30, isPrivate = true } = {}
) {
  const body = {
    success: true,
    message,
    data
  };

  if (meta) {
    body.meta = meta;
  }

  const etag = computeWeakEtag(body);
  const visibility = isPrivate ? "private" : "public";
  res.setHeader("ETag", etag);
  res.setHeader(
    "Cache-Control",
    `${visibility}, max-age=${maxAgeSeconds}, stale-while-revalidate=30`
  );
  res.setHeader("Vary", "Authorization");

  const ifNoneMatch = req.headers && req.headers["if-none-match"];
  if (typeof ifNoneMatch === "string" && ifNoneMatch.trim() === etag) {
    return res.status(304).end();
  }

  return res.status(statusCode).json(body);
}

module.exports = {
  computeWeakEtag,
  sendCachedSuccess
};
