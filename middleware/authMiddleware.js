const jwt = require("jsonwebtoken");
const { sendError } = require("../utils/response");

function extractBearerToken(authHeader) {
  if (!authHeader || typeof authHeader !== "string") {
    return { error: "Authorization token tidak ditemukan." };
  }

  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer" || !parts[1]) {
    return { error: "Format token tidak valid." };
  }

  return { token: parts[1] };
}

function authMiddleware(req, res, next) {
  try {
    const { token, error } = extractBearerToken(req.headers.authorization);
    if (error) {
      return sendError(res, 401, error);
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = {
      id: decoded.id,
      nama: decoded.nama,
      email: decoded.email,
      role: decoded.role
    };

    return next();
  } catch (err) {
    return sendError(res, 401, "Token tidak valid atau telah kedaluwarsa.");
  }
}

function optionalAuthMiddleware(req, res, next) {
  const { token } = extractBearerToken(req.headers.authorization);
  if (!token) {
    req.user = null;
    return next();
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = {
      id: decoded.id,
      nama: decoded.nama,
      email: decoded.email,
      role: decoded.role
    };
  } catch (err) {
    req.user = null;
  }

  return next();
}

module.exports = {
  authMiddleware,
  optionalAuthMiddleware
};
