require("dotenv").config();

const path = require("path");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const connectDatabase = require("./config/db");
const errorHandler = require("./middleware/errorHandler");
const requestLogger = require("./middleware/requestLogger");
const { apiLimiter } = require("./middleware/rateLimiter");
const { sendError } = require("./utils/response");

function buildCorsOptions() {
  const allowedOrigins = (process.env.CORS_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (allowedOrigins.length === 0) {
    return { origin: true, credentials: true };
  }

  return {
    credentials: true,
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      const err = new Error("Origin tidak diizinkan oleh kebijakan CORS.");
      err.statusCode = 403;
      return callback(err);
    }
  };
}

const app = express();

app.disable("x-powered-by");
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false
  })
);
app.use(cors(buildCorsOptions()));
app.use(requestLogger);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

// Swagger UI, OpenAPI JSON, dan aset UI statis dimuat sebelum middleware DB
// agar tetap dapat diakses meskipun koneksi database sedang belum aktif.
app.use(require("./docs/swagger"));
app.use(express.static(path.join(__dirname, "public")));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

let databaseReady = false;
let databasePromise = null;

async function ensureDatabase(req, res, next) {
  try {
    if (!databaseReady) {
      if (!databasePromise) {
        databasePromise = connectDatabase();
      }
      await databasePromise;
      databaseReady = true;
    }
    return next();
  } catch (error) {
    console.error("Database initialization failed:", error.message);
    databasePromise = null;
    return sendError(res, 500, "Inisialisasi koneksi database gagal.");
  }
}

app.use("/api", apiLimiter, ensureDatabase, require("./routes/api"));

app.use("/api", (req, res) => {
  return sendError(res, 404, "Endpoint API tidak ditemukan.");
});

app.use(errorHandler);

if (require.main === module && !process.env.VERCEL) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`MorningTech running at http://localhost:${port}`);
    console.log(`Swagger UI: http://localhost:${port}/api-docs`);
  });
}

module.exports = app;
