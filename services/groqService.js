const { extractArticleContent } = require("./contentExtractor");

const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_MODEL = "openai/gpt-oss-20b";
const GROQ_TIMEOUT_MS = 9000;

function createServiceError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function stripCodeFences(text) {
  return String(text || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

async function callGroqChat(messages, { temperature = 0.3, maxTokens = 1400, jsonMode = false } = {}) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw createServiceError(
      503,
      "GROQ_API_KEY belum dikonfigurasi pada environment server. Tambahkan GROQ_API_KEY untuk menggunakan fitur analisis dan chatbot."
    );
  }

  const model = process.env.GROQ_MODEL || DEFAULT_MODEL;
  const body = {
    model,
    messages,
    temperature,
    max_tokens: maxTokens
  };

  if (model.startsWith("openai/gpt-oss")) {
    body.reasoning_effort = "low";
  }

  if (jsonMode) {
    body.response_format = { type: "json_object" };
  }

  let response;
  try {
    response = await fetch(GROQ_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(GROQ_TIMEOUT_MS)
    });
  } catch (err) {
    throw createServiceError(
      504,
      "Gagal menghubungi Groq API (timeout atau gangguan jaringan)."
    );
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw createServiceError(
      502,
      `Groq API mengembalikan error (${response.status}): ${errText.slice(0, 200)}`
    );
  }

  const payload = await response.json();
  const content =
    payload &&
    payload.choices &&
    payload.choices[0] &&
    payload.choices[0].message &&
    payload.choices[0].message.content;

  if (!content) {
    throw createServiceError(502, "Groq API tidak mengembalikan isi respons.");
  }

  return {
    content: content.trim(),
    model: payload.model || model
  };
}

async function analyzeArticleWithGroq(article) {
  const tagsText = Array.isArray(article.tags) && article.tags.length > 0
    ? article.tags.join(", ")
    : "teknologi";

  const extractedContent = await extractArticleContent(article.url).catch(() => null);

  const systemPrompt = [
    "Anda adalah analis berita teknologi berbahasa Indonesia yang objektif dan ringkas.",
    "Analisis artikel IT yang diberikan dan kembalikan HANYA objek JSON valid tanpa teks tambahan.",
    'Format JSON wajib: {"summary_id": "ringkasan 2-3 kalimat dalam Bahasa Indonesia yang jelas", "sentiment": "positive"|"neutral"|"negative", "impact_level": "low"|"medium"|"high", "key_points": ["poin 1", "poin 2", "poin 3"]}.',
    "Gunakan bahasa editorial yang langsung ke inti, tanpa hiperbola pemasaran."
  ].join(" ");

  const promptParts = [
    `Judul: ${article.title}`,
    `Penulis: ${article.author || "Tidak diketahui"}`,
    `Topik: ${tagsText}`,
    `Ringkasan asli: ${article.summary || "(tidak ada ringkasan tambahan)"}`,
    `URL: ${article.url}`
  ];

  if (extractedContent) {
    promptParts.push(`Cuplikan isi artikel:\n${extractedContent}`);
  }

  const userPrompt = promptParts.join("\n");

  const { content, model } = await callGroqChat(
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt }
    ],
    { temperature: 0.2, maxTokens: 1400, jsonMode: true }
  );

  let parsed;
  try {
    parsed = JSON.parse(stripCodeFences(content));
  } catch (err) {
    parsed = {
      summary_id: cleanFallbackSummary(content, article.title),
      sentiment: "neutral",
      impact_level: "medium",
      key_points: ["Artikel teknologi terbaru yang perlu ditinjau lebih lanjut."]
    };
  }

  const validSentiments = ["positive", "neutral", "negative"];
  const validImpacts = ["low", "medium", "high"];

  const sentiment = validSentiments.includes(parsed.sentiment)
    ? parsed.sentiment
    : "neutral";
  const impactLevel = validImpacts.includes(parsed.impact_level)
    ? parsed.impact_level
    : "medium";
  const keyPoints = Array.isArray(parsed.key_points)
    ? parsed.key_points.map((p) => String(p).trim()).filter(Boolean).slice(0, 5)
    : [];

  return {
    summary_id:
      typeof parsed.summary_id === "string" && parsed.summary_id.trim()
        ? parsed.summary_id.trim()
        : `Ringkasan untuk artikel "${article.title}".`,
    sentiment,
    impact_level: impactLevel,
    key_points:
      keyPoints.length > 0
        ? keyPoints
        : ["Tinjau artikel asli untuk detail teknis lengkap."],
    model_used: model
  };
}

function cleanFallbackSummary(rawText, title) {
  const cleaned = stripCodeFences(rawText).slice(0, 500);
  return cleaned || `Ringkasan untuk artikel "${title}".`;
}

function buildChatMessages({ userMessage, historyMessages = [], contextArticles = [] }) {
  const articleContextLines =
    contextArticles.length > 0
      ? contextArticles.map((art, index) => {
          const sourceName = art.source && art.source.name ? art.source.name : "Sumber IT";
          const summary = art.summary ? art.summary.slice(0, 220) : "Tanpa ringkasan";
          return `${index + 1}. [ID:${art.id}] ${art.title} (${sourceName}) — ${summary} | Link: ${art.url}`;
        })
      : ["Belum ada artikel di database. Sarankan pengguna menekan tombol Sync Berita terlebih dahulu."];

  const systemPrompt = [
    "Anda adalah asisten briefing berita IT pagi di aplikasi MorningTech.",
    "Jawab dalam Bahasa Indonesia yang santai, jelas, ringkas, dan editorial.",
    "Gunakan HANYA daftar berita IT terbaru dari database berikut sebagai fakta berita hari ini; jangan mengarang berita yang tidak ada di daftar.",
    "Jika pengguna bertanya istilah teknis dari berita tersebut, Anda boleh menjelaskannya secara ringkas.",
    "Format jawaban agar sangat nyaman dibaca di panel samping yang ringkas: gunakan subjudul singkat dan poin bullet padat (1-2 kalimat per poin). Hindari tabel lebar dan emoji berlebihan kecuali pengguna memintanya.",
    "Saat merujuk artikel, sebutkan judul singkatnya agar mudah ditemukan di feed.",
    "\nDaftar Berita IT Terbaru di Database:",
    ...articleContextLines
  ].join("\n");

  const recentHistory = historyMessages.slice(-8).map((msg) => ({
    role: msg.sender === "assistant" ? "assistant" : "user",
    content: msg.content
  }));

  return [
    { role: "system", content: systemPrompt },
    ...recentHistory,
    { role: "user", content: userMessage }
  ];
}

function extractReferencedArticleIds(content, contextArticles = []) {
  const lowerReply = String(content || "").toLowerCase();
  const matchedIds = contextArticles
    .filter((art) => {
      const titleSnippet = art.title.toLowerCase().slice(0, 24);
      return lowerReply.includes(titleSnippet) || lowerReply.includes(`[id:${art.id}]`);
    })
    .map((art) => art.id);

  return matchedIds.length > 0
    ? matchedIds.slice(0, 5)
    : contextArticles.slice(0, 3).map((art) => art.id);
}

async function chatWithGroq({ userMessage, historyMessages = [], contextArticles = [] }) {
  const messages = buildChatMessages({ userMessage, historyMessages, contextArticles });

  const { content, model } = await callGroqChat(messages, {
    temperature: 0.4,
    maxTokens: 1600
  });

  return {
    reply: content,
    model,
    referencedArticleIds: extractReferencedArticleIds(content, contextArticles)
  };
}

async function chatWithGroqStream({
  userMessage,
  historyMessages = [],
  contextArticles = [],
  onDelta
}) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw createServiceError(
      503,
      "GROQ_API_KEY belum dikonfigurasi pada environment server. Tambahkan GROQ_API_KEY untuk menggunakan fitur analisis dan chatbot."
    );
  }

  const model = process.env.GROQ_MODEL || DEFAULT_MODEL;
  const messages = buildChatMessages({ userMessage, historyMessages, contextArticles });
  const body = {
    model,
    messages,
    temperature: 0.4,
    max_tokens: 1600,
    stream: true
  };

  if (model.startsWith("openai/gpt-oss")) {
    body.reasoning_effort = "low";
  }

  let response;
  try {
    response = await fetch(GROQ_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25000)
    });
  } catch (err) {
    throw createServiceError(
      504,
      "Gagal menghubungi Groq API stream (timeout atau gangguan jaringan)."
    );
  }

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => "");
    throw createServiceError(
      502,
      `Groq API stream mengembalikan error (${response.status}): ${errText.slice(0, 200)}`
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let fullReply = "";
  let resolvedModel = model;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith("data:")) continue;
        const dataStr = line.slice(5).trim();
        if (!dataStr || dataStr === "[DONE]") continue;

        try {
          const parsed = JSON.parse(dataStr);
          if (parsed.model) resolvedModel = parsed.model;
          const delta =
            parsed.choices &&
            parsed.choices[0] &&
            parsed.choices[0].delta &&
            parsed.choices[0].delta.content;

          if (typeof delta === "string" && delta.length > 0) {
            fullReply += delta;
            if (typeof onDelta === "function") {
              onDelta(delta);
            }
          }
        } catch (err) {
          // Ignore malformed keep-alive chunk
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  const reply = fullReply.trim();
  if (!reply) {
    throw createServiceError(502, "Groq API stream tidak mengembalikan konten jawaban.");
  }

  return {
    reply,
    model: resolvedModel,
    referencedArticleIds: extractReferencedArticleIds(reply, contextArticles)
  };
}

async function generateMorningBriefingWithGroq(articles = [], interests = []) {
  const listLines = articles.slice(0, 12).map((art, idx) => {
    const sourceName = art.source && art.source.name ? art.source.name : "Sumber IT";
    const summary = art.summary ? art.summary.slice(0, 220) : "Tanpa ringkasan";
    return `${idx + 1}. [ID:${art.id}] ${art.title} (${sourceName}) — ${summary}`;
  });

  const interestNote =
    Array.isArray(interests) && interests.length > 0
      ? `Prioritaskan berita yang relevan dengan watchlist pengguna: ${interests.join(", ")}.`
      : "Pilih berita teknologi paling berdampak tinggi bagi developer dan tim IT.";

  const systemPrompt = [
    "Anda adalah editor briefing pagi teknologi (MorningTech).",
    "Kembalikan HANYA JSON valid tanpa teks tambahan dengan format:",
    '{"headline": "judul singkat briefing pagi", "overview": "ringkasan eksekutif 2-3 kalimat", "topStories": [{"articleId": 1, "title": "judul singkat", "whyItMatters": "kenapa penting bagi tim IT", "impact": "high"|"medium"|"low"}], "actionItems": ["langkah konkret 1", "langkah konkret 2"]}.',
    "Pilih maksimal 5 topStories dari daftar berita yang tersedia. Jangan mengarang berita.",
    interestNote
  ].join(" ");

  const { content, model } = await callGroqChat(
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: `Daftar berita terbaru:\n${listLines.join("\n")}` }
    ],
    { temperature: 0.25, maxTokens: 1600, jsonMode: true }
  );

  let parsed;
  try {
    parsed = JSON.parse(stripCodeFences(content));
  } catch (err) {
    parsed = {
      headline: "MorningTech Briefing Hari Ini",
      overview: cleanFallbackSummary(content, "MorningTech Briefing"),
      topStories: articles.slice(0, 3).map((a) => ({
        articleId: a.id,
        title: a.title,
        whyItMatters: a.summary ? a.summary.slice(0, 140) : "Berita IT terbaru yang relevan.",
        impact: "medium"
      })),
      actionItems: ["Tinjau artikel utama dan simpan yang relevan ke koleksi tim."]
    };
  }

  return {
    headline:
      typeof parsed.headline === "string" && parsed.headline.trim()
        ? parsed.headline.trim()
        : "MorningTech Briefing Hari Ini",
    overview:
      typeof parsed.overview === "string" && parsed.overview.trim()
        ? parsed.overview.trim()
        : "Ringkasan eksekutif berita IT terbaru hari ini.",
    topStories: Array.isArray(parsed.topStories) ? parsed.topStories.slice(0, 5) : [],
    actionItems: Array.isArray(parsed.actionItems)
      ? parsed.actionItems.map((item) => String(item).trim()).filter(Boolean).slice(0, 5)
      : [],
    model
  };
}

module.exports = {
  analyzeArticleWithGroq,
  chatWithGroq,
  chatWithGroqStream,
  generateMorningBriefingWithGroq
};
