const { assertSafeExternalUrl } = require("../utils/urlGuard");

const CONTENT_TIMEOUT_MS = 3500;
const CONTENT_MAX_BYTES = 180000;

function decodeHtmlEntities(text) {
  return String(text || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) ? String.fromCharCode(code) : " ";
    });
}

function stripTagsAndCollapse(rawHtml) {
  return decodeHtmlEntities(
    String(rawHtml || "")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(script|style|noscript|svg|iframe|canvas|nav|footer|header|aside|form)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
      .replace(/<\/(p|div|li|h[1-6]|blockquote|section|article|br)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/[ \t\r\f\v]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

function extractReadableTextFromHtml(html, maxChars = 3200) {
  if (!html || typeof html !== "string") return "";

  const articleMatch = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  if (articleMatch && articleMatch[1]) {
    const cleaned = stripTagsAndCollapse(articleMatch[1]);
    if (cleaned.length >= 160) {
      return cleaned.slice(0, maxChars).trim();
    }
  }

  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  if (mainMatch && mainMatch[1]) {
    const cleaned = stripTagsAndCollapse(mainMatch[1]);
    if (cleaned.length >= 160) {
      return cleaned.slice(0, maxChars).trim();
    }
  }

  const bodyMatch = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  const target = bodyMatch && bodyMatch[1] ? bodyMatch[1] : html;
  return stripTagsAndCollapse(target).slice(0, maxChars).trim();
}

async function extractArticleContent(articleUrl, { maxChars = 3200 } = {}) {
  if (!articleUrl || typeof articleUrl !== "string") return null;
  if (/news\.ycombinator\.com\/item/i.test(articleUrl)) return null;
  if (/\.(pdf|zip|tar|gz|mp4|mp3|png|jpe?g|gif|webp)(\?.*)?$/i.test(articleUrl)) return null;

  try {
    await assertSafeExternalUrl(articleUrl);

    const response = await fetch(articleUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; MorningTechReader/2.0)",
        Accept: "text/html,application/xhtml+xml"
      },
      redirect: "follow",
      signal: AbortSignal.timeout(CONTENT_TIMEOUT_MS)
    });

    if (!response.ok) return null;
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.toLowerCase().includes("text/html")) return null;

    let html = "";
    if (response.body && typeof response.body.getReader === "function") {
      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let totalBytes = 0;

      try {
        while (totalBytes < CONTENT_MAX_BYTES) {
          const { done, value } = await reader.read();
          if (done) break;
          totalBytes += value.byteLength;
          html += decoder.decode(value, { stream: true });
        }
      } finally {
        reader.cancel().catch(() => {});
      }
    } else {
      html = (await response.text()).slice(0, CONTENT_MAX_BYTES);
    }

    const extracted = extractReadableTextFromHtml(html, maxChars);
    return extracted.length >= 120 ? extracted : null;
  } catch (err) {
    return null;
  }
}

module.exports = {
  extractReadableTextFromHtml,
  extractArticleContent
};
