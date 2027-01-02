// Smoke test dokumentasi OpenAPI, routing parity, proteksi JWT/Role, dan UI statis tanpa database sungguhan.
const assert = require("node:assert/strict");
const test = require("node:test");
const jwt = require("jsonwebtoken");

process.env.NODE_ENV = "development";
delete process.env.POSTGRES_URL;
process.env.DB_DIALECT = "postgres";
process.env.DB_USER = "postgres";
process.env.DB_DATABASE = "morningtech_test";
process.env.JWT_SECRET = "test-only-access-secret";
process.env.JWT_REFRESH_SECRET = "test-only-refresh-secret";

let databaseCalls = 0;
const dbPath = require.resolve("../config/db");
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: async () => {
    databaseCalls += 1;
  }
};

const app = require("../index");
const apiRouter = require("../routes/api");

const PUBLIC_OPERATIONS = new Set([
  "get /health",
  "post /auth/register",
  "post /auth/login",
  "post /auth/refresh",
  "get /articles",
  "get /articles/{id}",
  "get /cron/sync",
  "get /collections/public/{slug}"
]);

test("UI statis, Swagger, OpenAPI 1-to-1 parity, proteksi JWT/Role, dan validasi dasar", async () => {
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const base = `http://127.0.0.1:${server.address().port}`;

    // 1. UI statis dan dokumentasi harus 200 tanpa menyentuh database
    const homeRes = await fetch(`${base}/`);
    assert.equal(homeRes.status, 200);
    assert.equal(homeRes.headers.get("x-content-type-options"), "nosniff");
    assert.equal(homeRes.headers.get("x-powered-by"), null);
    assert.match(await homeRes.text(), /MorningTech/);

    const cssRes = await fetch(`${base}/styles.css`);
    assert.equal(cssRes.status, 200);

    const jsRes = await fetch(`${base}/app.js`);
    assert.equal(jsRes.status, 200);

    const manifestRes = await fetch(`${base}/manifest.json`);
    assert.equal(manifestRes.status, 200);

    const swRes = await fetch(`${base}/sw.js`);
    assert.equal(swRes.status, 200);

    const docsRes = await fetch(`${base}/api-docs`);
    assert.equal(docsRes.status, 200);
    assert.match(await docsRes.text(), /SwaggerUIBundle/);

    const specRes = await fetch(`${base}/openapi.json`);
    assert.equal(specRes.status, 200);
    const spec = await specRes.json();

    assert.equal(spec.openapi, "3.0.3");
    assert.equal(spec.info.version, "2.0.0");
    assert.equal(spec.servers[0].url, "/api");
    assert.equal(databaseCalls, 0);

    // 2. Parity 1-to-1 antara routes/api.js dan docs/openapi.json
    const actualOps = apiRouter.stack
      .filter((layer) => layer.route)
      .flatMap((layer) =>
        Object.keys(layer.route.methods).map(
          (method) => `${method} ${layer.route.path.replace(/:(\w+)/g, "{$1}")}`
        )
      );

    const documentedOps = Object.entries(spec.paths).flatMap(([routePath, ops]) =>
      Object.keys(ops).map((method) => `${method} ${routePath}`)
    );

    assert.deepEqual(documentedOps.sort(), actualOps.sort());
    assert.equal(documentedOps.length, 50);

    // 3. Verifikasi security definition setiap operasi
    for (const [routePath, ops] of Object.entries(spec.paths)) {
      for (const [method, op] of Object.entries(ops)) {
        const key = `${method} ${routePath}`;
        if (PUBLIC_OPERATIONS.has(key)) {
          assert.deepEqual(op.security, [], `Expected public security on ${key}`);
        } else {
          assert.deepEqual(
            op.security,
            [{ bearerAuth: [] }],
            `Expected bearerAuth security on ${key}`
          );
        }
      }
    }

    // 4. Verifikasi seluruh $ref schema valid
    const verifyRefs = (node) => {
      if (!node || typeof node !== "object") return;
      if (typeof node.$ref === "string") {
        const schemaName = node.$ref.split("/").pop();
        assert.ok(spec.components.schemas[schemaName], `Missing schema ref: ${node.$ref}`);
      }
      for (const child of Object.values(node)) {
        verifyRefs(child);
      }
    };
    verifyRefs(spec);

    // 5. Proteksi 401 tanpa token dan 403 untuk role tidak berizin
    const protectedEndpoints = [
      "/api/dashboard/summary",
      "/api/sources",
      "/api/collections",
      "/api/bookmarks",
      "/api/analyses",
      "/api/chats"
    ];

    const guestToken = jwt.sign(
      { id: 99, nama: "Guest", email: "guest@test.com", role: "guest" },
      process.env.JWT_SECRET,
      { expiresIn: "5m" }
    );

    for (const endpoint of protectedEndpoints) {
      const noTokenRes = await fetch(`${base}${endpoint}`);
      assert.equal(noTokenRes.status, 401, `Expected 401 on ${endpoint}`);
      const noTokenBody = await noTokenRes.json();
      assert.equal(noTokenBody.message, "Authorization token tidak ditemukan.");

      const wrongRoleRes = await fetch(`${base}${endpoint}`, {
        headers: { Authorization: `Bearer ${guestToken}` }
      });
      assert.equal(wrongRoleRes.status, 403, `Expected 403 on ${endpoint}`);
    }

    assert.equal(databaseCalls, 1);

    // 6. Validasi input kosong (400)
    for (const path of ["/api/auth/register", "/api/auth/login", "/api/auth/refresh"]) {
      const res = await fetch(`${base}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}"
      });
      assert.equal(res.status, 400, `Expected 400 on empty body for ${path}`);
    }

    // 7. Healthcheck endpoint mengembalikan 200 atau 503 (ketika DB tidak aktif) dengan header keamanan
    const healthRes = await fetch(`${base}/api/health`);
    assert.ok(
      healthRes.status === 200 || healthRes.status === 503,
      `Expected 200 or 503 on /api/health, got ${healthRes.status}`
    );
    assert.equal(healthRes.headers.get("x-content-type-options"), "nosniff");
    const healthBody = await healthRes.json();
    assert.equal(typeof healthBody.success, "boolean");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    const db = require("../models");
    await db.sequelize.close().catch(() => {});
  }
});
