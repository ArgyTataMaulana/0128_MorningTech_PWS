const db = require("../models");

const REQUEST_TIMEOUT_MS = 5000;
const USER_AGENT = "MorningTechPWS/1.0 (+https://github.com/0128_MorningTech_PWS)";

let syncInProgress = null;

function cleanText(raw) {
  if (!raw || typeof raw !== "string") return "";
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function extractXmlTag(block, tagName) {
  const regex = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const match = block.match(regex);
  return match ? cleanText(match[1]) : "";
}

function extractAtomLink(block) {
  const attrMatch = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (attrMatch && attrMatch[1]) return attrMatch[1].trim();
  return extractXmlTag(block, "link");
}

async function fetchDevToArticles(baseUrl, limit = 10) {
  const url = baseUrl.includes("?")
    ? baseUrl
    : `${baseUrl}?top=1&per_page=${limit}`;

  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });

  if (!response.ok) {
    throw new Error(`Dev.to HTTP ${response.status}`);
  }

  const items = await response.json();
  if (!Array.isArray(items)) return [];

  return items
    .filter((item) => item && item.title && item.url)
    .slice(0, limit)
    .map((item) => ({
      title: String(item.title).slice(0, 350),
      summary: cleanText(item.description || "").slice(0, 1000) || null,
      url: String(item.url),
      author: item.user && item.user.name ? String(item.user.name).slice(0, 160) : "Dev.to Community",
      image_url: item.cover_image || item.social_image || null,
      tags: Array.isArray(item.tag_list)
        ? item.tag_list.map((t) => String(t).toLowerCase()).slice(0, 6)
        : [],
      published_at: item.published_at ? new Date(item.published_at) : new Date()
    }));
}

async function fetchHackerNewsArticles(topUrl, limit = 10) {
  const response = await fetch(topUrl, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });

  if (!response.ok) {
    throw new Error(`Hacker News HTTP ${response.status}`);
  }

  const ids = await response.json();
  if (!Array.isArray(ids)) return [];

  const targetIds = ids.slice(0, Math.min(limit + 6, 18));
  const settled = await Promise.allSettled(
    targetIds.map(async (id) => {
      const res = await fetch(
        `https://hacker-news.firebaseio.com/v0/item/${id}.json`,
        {
          headers: { "User-Agent": USER_AGENT },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
        }
      );
      if (!res.ok) return null;
      return res.json();
    })
  );

  const articles = [];
  for (const result of settled) {
    if (articles.length >= limit) break;
    if (result.status !== "fulfilled" || !result.value) continue;

    const item = result.value;
    if (item.type !== "story" || !item.title) continue;

    const articleUrl = item.url || `https://news.ycombinator.com/item?id=${item.id}`;
    const score = typeof item.score === "number" ? item.score : 0;
    const comments = typeof item.descendants === "number" ? item.descendants : 0;

    articles.push({
      title: String(item.title).slice(0, 350),
      summary: item.text
        ? cleanText(item.text).slice(0, 1000)
        : `Diskusi teknologi populer di Hacker News (${score} poin, ${comments} komentar).`,
      url: String(articleUrl),
      author: item.by ? String(item.by).slice(0, 160) : "Hacker News",
      image_url: null,
      tags: ["hackernews", "tech"],
      published_at: item.time ? new Date(item.time * 1000) : new Date()
    });
  }

  return articles;
}

async function fetchSimpleRssArticles(rssUrl, limit = 8) {
  const response = await fetch(rssUrl, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml"
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });

  if (!response.ok) {
    throw new Error(`RSS HTTP ${response.status}`);
  }

  const xml = await response.text();
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) || [];
  const articles = [];

  for (const block of blocks.slice(0, limit)) {
    const title = extractXmlTag(block, "title");
    const link = extractAtomLink(block);
    if (!title || !link || !/^https?:\/\//i.test(link)) continue;

    const description =
      extractXmlTag(block, "description") ||
      extractXmlTag(block, "summary") ||
      extractXmlTag(block, "content");
    const author =
      extractXmlTag(block, "dc:creator") ||
      extractXmlTag(block, "author") ||
      "RSS Feed";
    const pubDate =
      extractXmlTag(block, "pubDate") ||
      extractXmlTag(block, "published") ||
      extractXmlTag(block, "updated");

    const parsedDate = pubDate ? new Date(pubDate) : new Date();
    articles.push({
      title: title.slice(0, 350),
      summary: description ? description.slice(0, 1000) : null,
      url: link,
      author: author.slice(0, 160),
      image_url: null,
      tags: ["rss", "tech"],
      published_at: Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate
    });
  }

  return articles;
}

async function fetchBySource(source) {
  if (source.type === "devto") {
    return fetchDevToArticles(source.url, 10);
  }
  if (source.type === "hackernews") {
    return fetchHackerNewsArticles(source.url, 10);
  }
  if (source.type === "rss") {
    return fetchSimpleRssArticles(source.url, 8);
  }
  return [];
}

async function runSync({ force = false } = {}) {
  const intervalHours = Number(process.env.SYNC_INTERVAL_HOURS) || 2;
  const activeSources = await db.Source.findAll({
    where: { is_active: true },
    order: [["id", "ASC"]]
  });

  if (activeSources.length === 0) {
    return {
      skipped: true,
      reason: "no_active_sources",
      added: 0,
      duplicates: 0,
      sourcesProcessed: 0,
      errors: [],
      lastSyncedAt: null
    };
  }

  const latestSync = activeSources.reduce((latest, src) => {
    if (!src.last_synced_at) return latest;
    const t = new Date(src.last_synced_at);
    return !latest || t > latest ? t : latest;
  }, null);

  if (!force && latestSync) {
    const articleCount = await db.Article.count();
    const elapsedMs = Date.now() - latestSync.getTime();
    if (articleCount > 0 && elapsedMs < intervalHours * 60 * 60 * 1000) {
      return {
        skipped: true,
        reason: "recent_sync",
        added: 0,
        duplicates: 0,
        sourcesProcessed: 0,
        errors: [],
        lastSyncedAt: latestSync
      };
    }
  }

  let added = 0;
  let duplicates = 0;
  let sourcesProcessed = 0;
  const errors = [];
  const syncTime = new Date();

  for (const source of activeSources) {
    try {
      const items = await fetchBySource(source);
      for (const item of items) {
        const [, created] = await db.Article.findOrCreate({
          where: { url: item.url },
          defaults: {
            source_id: source.id,
            title: item.title,
            summary: item.summary,
            url: item.url,
            author: item.author,
            image_url: item.image_url,
            tags: item.tags,
            published_at: item.published_at
          }
        });

        if (created) {
          added += 1;
        } else {
          duplicates += 1;
        }
      }

      await source.update({ last_synced_at: syncTime });
      sourcesProcessed += 1;
    } catch (err) {
      errors.push({
        sourceId: source.id,
        sourceName: source.name,
        error: err.message
      });
    }
  }

  return {
    skipped: false,
    added,
    duplicates,
    sourcesProcessed,
    errors,
    lastSyncedAt: syncTime
  };
}

function syncNewsArticles(options = {}) {
  if (syncInProgress) {
    return syncInProgress;
  }

  syncInProgress = runSync(options).finally(() => {
    syncInProgress = null;
  });

  return syncInProgress;
}

module.exports = {
  syncNewsArticles,
  fetchDevToArticles,
  fetchHackerNewsArticles,
  fetchSimpleRssArticles
};
