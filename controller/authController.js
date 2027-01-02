const crypto = require("crypto");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { Op } = require("sequelize");
const db = require("../models");
const { sendSuccess, sendError } = require("../utils/response");

function hashToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseDurationToMs(durationStr, fallbackMs) {
  if (!durationStr || typeof durationStr !== "string") return fallbackMs;
  const match = durationStr.trim().match(/^(\d+)([smhd])$/i);
  if (!match) return fallbackMs;

  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000
  };
  return amount * (multipliers[unit] || 1000);
}

function getRefreshSecret() {
  return process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET;
}

function signAccessToken(user) {
  return jwt.sign(
    {
      id: user.id,
      nama: user.nama,
      email: user.email,
      role: user.role
    },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRES || "15m"
    }
  );
}

function signRefreshToken(user) {
  const expiresIn = process.env.JWT_REFRESH_EXPIRES || "7d";
  const token = jwt.sign(
    {
      id: user.id,
      role: user.role,
      type: "refresh",
      jti: crypto.randomUUID()
    },
    getRefreshSecret(),
    { expiresIn }
  );

  const expiresAt = new Date(
    Date.now() + parseDurationToMs(expiresIn, 7 * 24 * 60 * 60 * 1000)
  );

  return { token, expiresAt };
}

function sanitizeUser(user) {
  return {
    id: user.id,
    nama: user.nama,
    email: user.email,
    role: user.role,
    interests: Array.isArray(user.interests) ? user.interests : [],
    createdAt: user.createdAt
  };
}

async function register(req, res, next) {
  try {
    const nama = typeof req.body.nama === "string" ? req.body.nama.trim() : "";
    const email =
      typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body.password === "string" ? req.body.password : "";

    if (!nama || !email || !password) {
      return sendError(res, 400, "Nama, email, dan password wajib diisi.");
    }

    if (!EMAIL_REGEX.test(email)) {
      return sendError(res, 400, "Format email tidak valid.");
    }

    if (password.length < 6) {
      return sendError(res, 400, "Password minimal terdiri dari 6 karakter.");
    }

    const existingUser = await db.User.findOne({ where: { email } });
    if (existingUser) {
      return sendError(res, 409, "Email sudah terdaftar.");
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await db.User.create({
      nama,
      email,
      password: hashedPassword,
      role: "user"
    });

    return sendSuccess(res, 201, "Registrasi berhasil.", sanitizeUser(user));
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const email =
      typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body.password === "string" ? req.body.password : "";

    if (!email || !password) {
      return sendError(res, 400, "Email dan password wajib diisi.");
    }

    const user = await db.User.findOne({ where: { email } });
    if (!user) {
      return sendError(res, 401, "Email atau password salah.");
    }

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) {
      return sendError(res, 401, "Email atau password salah.");
    }

    const accessToken = signAccessToken(user);
    const { token: refreshToken, expiresAt } = signRefreshToken(user);

    await db.RefreshToken.create({
      user_id: user.id,
      token: hashToken(refreshToken),
      expires_at: expiresAt
    });

    return sendSuccess(res, 200, "Login berhasil.", {
      user: sanitizeUser(user),
      accessToken,
      refreshToken
    });
  } catch (err) {
    return next(err);
  }
}

async function refresh(req, res, next) {
  try {
    const incomingToken =
      typeof req.body.refreshToken === "string" ? req.body.refreshToken.trim() : "";

    if (!incomingToken) {
      return sendError(res, 400, "Refresh token wajib diisi.");
    }

    let decoded;
    try {
      decoded = jwt.verify(incomingToken, getRefreshSecret());
    } catch (err) {
      return sendError(res, 401, "Refresh token tidak valid atau telah kedaluwarsa.");
    }

    const storedToken = await db.RefreshToken.findOne({
      where: {
        token: {
          [Op.in]: [hashToken(incomingToken), incomingToken]
        }
      }
    });

    if (
      !storedToken ||
      storedToken.revoked_at ||
      new Date(storedToken.expires_at) <= new Date()
    ) {
      return sendError(res, 401, "Refresh token sudah dicabut atau kedaluwarsa.");
    }

    const user = await db.User.findByPk(decoded.id);
    if (!user) {
      return sendError(res, 401, "Pengguna tidak ditemukan.");
    }

    // Rotate refresh token so leaked tokens cannot be reused.
    await storedToken.update({ revoked_at: new Date() });

    const newAccessToken = signAccessToken(user);
    const { token: newRefreshToken, expiresAt } = signRefreshToken(user);

    await db.RefreshToken.create({
      user_id: user.id,
      token: hashToken(newRefreshToken),
      expires_at: expiresAt
    });

    return sendSuccess(res, 200, "Token berhasil diperbarui.", {
      user: sanitizeUser(user),
      accessToken: newAccessToken,
      refreshToken: newRefreshToken
    });
  } catch (err) {
    return next(err);
  }
}

async function logout(req, res, next) {
  try {
    const incomingToken =
      req.body && typeof req.body.refreshToken === "string"
        ? req.body.refreshToken.trim()
        : "";

    if (incomingToken) {
      await db.RefreshToken.update(
        { revoked_at: new Date() },
        {
          where: {
            token: {
              [Op.in]: [hashToken(incomingToken), incomingToken]
            },
            user_id: req.user.id,
            revoked_at: null
          }
        }
      );
    } else {
      await db.RefreshToken.update(
        { revoked_at: new Date() },
        {
          where: {
            user_id: req.user.id,
            revoked_at: null
          }
        }
      );
    }

    return sendSuccess(res, 200, "Logout berhasil. Refresh token telah dicabut.");
  } catch (err) {
    return next(err);
  }
}

async function me(req, res, next) {
  try {
    const user = await db.User.findByPk(req.user.id, {
      attributes: ["id", "nama", "email", "role", "interests", "createdAt"]
    });

    if (!user) {
      return sendError(res, 404, "Pengguna tidak ditemukan.");
    }

    return sendSuccess(res, 200, "Profil pengguna berhasil diambil.", sanitizeUser(user));
  } catch (err) {
    return next(err);
  }
}

async function updatePreferences(req, res, next) {
  try {
    if (!Array.isArray(req.body.interests)) {
      return sendError(res, 400, "Field interests harus berupa array string topik teknologi.");
    }

    const normalized = [];
    const seen = new Set();
    for (const raw of req.body.interests) {
      if (typeof raw !== "string") continue;
      const cleaned = raw.trim().toLowerCase().slice(0, 32);
      if (!cleaned || seen.has(cleaned)) continue;
      seen.add(cleaned);
      normalized.push(cleaned);
      if (normalized.length >= 20) break;
    }

    const user = await db.User.findByPk(req.user.id);
    if (!user) {
      return sendError(res, 404, "Pengguna tidak ditemukan.");
    }

    await user.update({ interests: normalized });
    return sendSuccess(res, 200, "Preferensi watchlist teknologi berhasil diperbarui.", sanitizeUser(user));
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  register,
  login,
  refresh,
  logout,
  me,
  updatePreferences
};
