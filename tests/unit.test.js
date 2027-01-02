const assert = require("node:assert/strict");
const test = require("node:test");

const { isPrivateOrReservedIp, assertSafeExternalUrl } = require("../utils/urlGuard");
const { canonicalizeUrl, normalizeTitle } = require("../utils/urlNormalizer");
const { scoreArticleForUser } = require("../utils/relevanceScorer");
const {
  exportCollectionToMarkdown,
  exportAnalysesToMarkdown
} = require("../utils/markdownExporter");
const { computeWeakEtag, sendCachedSuccess } = require("../utils/httpCache");
const { extractReadableTextFromHtml } = require("../services/contentExtractor");
const { createRateLimiter } = require("../middleware/rateLimiter");

test("SSRF Guard memblokir IP privat/internal dan protokol non-HTTP", async () => {
  for (const blockedIp of [
    "127.0.0.1",
    "10.0.0.5",
    "172.16.0.1",
    "192.168.1.10",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "fc00::1",
    "fe80::1",
    "::ffff:127.0.0.1"
  ]) {
    assert.equal(isPrivateOrReservedIp(blockedIp), true, `Expected blocked: ${blockedIp}`);
  }

  for (const publicIp of ["1.1.1.1", "8.8.8.8", "93.184.216.34"]) {
    assert.equal(isPrivateOrReservedIp(publicIp), false, `Expected allowed: ${publicIp}`);
  }

  await assert.rejects(() => assertSafeExternalUrl("file:///etc/passwd"));
  await assert.rejects(() => assertSafeExternalUrl("http://localhost:3000/api/health"));
  await assert.rejects(() => assertSafeExternalUrl("http://127.0.0.1/rss"));
  await assert.rejects(() => assertSafeExternalUrl("http://169.254.169.254/latest/meta-data"));

  const safeUrl = await assertSafeExternalUrl("https://example.com/feed.xml", {
    skipDnsLookup: true
  });
  assert.equal(safeUrl, "https://example.com/feed.xml");
});

test("URL Normalizer menghapus tracking params, fragment, dan menormalkan judul", () => {
  const cleaned = canonicalizeUrl(
    "HTTPS://Example.COM/posts/node-24/?utm_source=hn&b=2&fbclid=xyz&a=1#comments"
  );
  assert.equal(cleaned, "https://example.com/posts/node-24?a=1&b=2");

  const normA = normalizeTitle("PostgreSQL 18: Faster Indexing & FTS!");
  const normB = normalizeTitle("postgresql 18 faster indexing fts");
  assert.equal(normA, normB);
});

test("Relevance Scorer menghitung skor kecocokan watchlist dan recency boost", () => {
  const article = {
    title: "Securing Node.js APIs with PostgreSQL Full-Text Search",
    summary: "Panduan praktis hardening backend nodejs dan postgres.",
    tags: ["nodejs", "security"],
    published_at: new Date().toISOString()
  };

  const result = scoreArticleForUser(article, ["nodejs", "security", "rust"]);
  assert.deepEqual(result.matchedInterests, ["nodejs", "security"]);
  // nodejs: tag(+3) + summary(+1) = 4; security: tag(+3) = 3; recency <24h (+2) => 9
  assert.ok(result.score >= 9, `Expected score >= 9, got ${result.score}`);

  const zeroMatch = scoreArticleForUser(
    { title: "Quantum Physics Update", summary: "Lab results", tags: ["science"] },
    ["nodejs", "postgres"]
  );
  assert.deepEqual(zeroMatch.matchedInterests, []);
  assert.equal(zeroMatch.score, 0);
});

test("Markdown Exporter merender koleksi dan analisis ke format Markdown valid", () => {
  const colMd = exportCollectionToMarkdown({
    name: "Backend Architecture",
    description: "Bacaan pilihan tim backend",
    bookmarks: [
      {
        is_read: false,
        note: "Wajib dibaca sebelum migrasi",
        article: {
          title: "Scaling Postgres Connections",
          url: "https://example.com/pg",
          summary: "Pooler tips",
          source: { name: "Dev.to" }
        }
      }
    ]
  });

  assert.match(colMd, /^# Backend Architecture/m);
  assert.match(colMd, /\[Scaling Postgres Connections\]\(https:\/\/example\.com\/pg\)/);
  assert.match(colMd, /Wajib dibaca sebelum migrasi/);

  const anMd = exportAnalysesToMarkdown([
    {
      article_id: 10,
      sentiment: "positive",
      impact_level: "high",
      model_used: "openai/gpt-oss-20b",
      summary_id: "Rilis baru membawa peningkatan performa signifikan.",
      key_points: ["Throughput naik 40%", "Memori lebih hemat"],
      user_note: "Coba di staging",
      article: { title: "Node 24 Release", url: "https://example.com/node24" }
    }
  ]);

  assert.match(anMd, /# MorningTech — Ringkasan Analisis Groq AI/);
  assert.match(anMd, /\[Node 24 Release\]\(https:\/\/example\.com\/node24\)/);
  assert.match(anMd, /- Throughput naik 40%/);
});

test("HTTP Cache menghasilkan weak ETag konsisten dan merespons 304 jika cocok", () => {
  const tag1 = computeWeakEtag({ hello: "world" });
  const tag2 = computeWeakEtag({ hello: "world" });
  assert.equal(tag1, tag2);
  assert.match(tag1, /^W\/"[0-9a-f]{40}"$/);

  const headers = {};
  let statusSent = null;
  let ended = false;
  const mockRes = {
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    status(code) {
      statusSent = code;
      return {
        end() {
          ended = true;
        },
        json(body) {
          return body;
        }
      };
    }
  };

  const payloadEnvelope = { success: true, message: "OK", data: { a: 1 } };
  const expectedTag = computeWeakEtag(payloadEnvelope);
  sendCachedSuccess(
    { headers: { "if-none-match": expectedTag } },
    mockRes,
    200,
    "OK",
    { a: 1 }
  );

  assert.equal(statusSent, 304);
  assert.equal(ended, true);
  assert.equal(headers.etag, expectedTag);
});

test("Content Extractor membersihkan script/nav dan mengekstrak isi <article>", () => {
  const html = `
    <html>
      <head><style>.x { color: red; }</style></head>
      <body>
        <nav>Menu Utama | Login</nav>
        <article>
          <h1>Arsitektur Web Service Modern</h1>
          <p>${"Artikel mendalam mengenai optimasi PostgreSQL dan caching HTTP pada layanan produksi modern. ".repeat(4)}</p>
          <script>console.log("ignore me")</script>
        </article>
        <footer>Copyright 2027</footer>
      </body>
    </html>
  `;

  const text = extractReadableTextFromHtml(html, 500);
  assert.match(text, /Arsitektur Web Service Modern/);
  assert.doesNotMatch(text, /console\.log/);
  assert.doesNotMatch(text, /Menu Utama/);
  assert.doesNotMatch(text, /Copyright 2027/);
});

test("Rate Limiter mengizinkan hingga batas max dan mengembalikan 429 setelahnya", () => {
  const limiter = createRateLimiter({
    windowMs: 10000,
    max: 2,
    keyPrefix: "unit-test"
  });

  const invoke = () => {
    const headers = {};
    let nextCalled = false;
    let statusCode = null;
    let jsonBody = null;

    const req = { ip: "203.0.113.10", headers: {} };
    const res = {
      setHeader(k, v) {
        headers[k.toLowerCase()] = v;
      },
      status(code) {
        statusCode = code;
        return {
          json(body) {
            jsonBody = body;
          }
        };
      }
    };

    limiter(req, res, () => {
      nextCalled = true;
    });

    return { nextCalled, statusCode, jsonBody, headers };
  };

  const r1 = invoke();
  const r2 = invoke();
  const r3 = invoke();

  assert.equal(r1.nextCalled, true);
  assert.equal(r2.nextCalled, true);
  assert.equal(r3.nextCalled, false);
  assert.equal(r3.statusCode, 429);
  assert.equal(r3.jsonBody.success, false);
  assert.ok(Number(r3.headers["retry-after"]) >= 1);
});
