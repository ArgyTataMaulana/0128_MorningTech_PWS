const db = require("../models");
const { assertSafeExternalUrl } = require("../utils/urlGuard");
const { scoreArticleForUser } = require("../utils/relevanceScorer");

const PUSH_TIMEOUT_MS = 6000;

function formatBriefingText(articles = [], userName = "") {
  const greeting = userName ? `Selamat pagi, ${userName}!` : "Selamat pagi!";
  const lines = [
    `MorningTech Briefing — ${greeting}`,
    "Top berita IT pilihan hari ini:",
    ""
  ];

  articles.slice(0, 5).forEach((art, idx) => {
    const sourceName = art.source && art.source.name ? art.source.name : "Tech";
    lines.push(`${idx + 1}. ${art.title} (${sourceName})`);
    lines.push(`   ${art.url}`);
  });

  if (articles.length === 0) {
    lines.push("Belum ada artikel baru hari ini.");
  }

  return lines.join("\n");
}

async function sendToChannel(channel, text) {
  if (!channel || !channel.channel_type) {
    throw new Error("Konfigurasi channel tidak valid.");
  }

  if (channel.channel_type === "discord") {
    await assertSafeExternalUrl(channel.webhook_url);
    const res = await fetch(channel.webhook_url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: String(text).slice(0, 1900) }),
      signal: AbortSignal.timeout(PUSH_TIMEOUT_MS)
    });
    if (!res.ok) {
      throw new Error(`Discord webhook HTTP ${res.status}`);
    }
    return { delivered: true, provider: "discord" };
  }

  if (channel.channel_type === "slack") {
    await assertSafeExternalUrl(channel.webhook_url);
    const res = await fetch(channel.webhook_url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: String(text).slice(0, 3500) }),
      signal: AbortSignal.timeout(PUSH_TIMEOUT_MS)
    });
    if (!res.ok) {
      throw new Error(`Slack webhook HTTP ${res.status}`);
    }
    return { delivered: true, provider: "slack" };
  }

  if (channel.channel_type === "telegram") {
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken) {
      const err = new Error("TELEGRAM_BOT_TOKEN belum dikonfigurasi pada server.");
      err.statusCode = 503;
      throw err;
    }

    const endpoint = `https://api.telegram.org/bot${botToken}/sendMessage`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: channel.telegram_chat_id,
        text: String(text).slice(0, 4000),
        disable_web_page_preview: true
      }),
      signal: AbortSignal.timeout(PUSH_TIMEOUT_MS)
    });

    if (!res.ok) {
      throw new Error(`Telegram Bot API HTTP ${res.status}`);
    }
    return { delivered: true, provider: "telegram" };
  }

  throw new Error(`Tipe channel tidak didukung: ${channel.channel_type}`);
}

async function dispatchMorningBriefings() {
  const activeChannels = await db.NotificationChannel.findAll({
    where: { is_active: true },
    include: [
      {
        model: db.User,
        as: "user",
        attributes: ["id", "nama", "interests"]
      }
    ]
  });

  if (activeChannels.length === 0) {
    return { totalChannels: 0, sent: 0, failed: 0 };
  }

  const latestArticles = await db.Article.findAll({
    include: [{ model: db.Source, as: "source", attributes: ["id", "name"] }],
    order: [["published_at", "DESC"]],
    limit: 20
  });

  const plainArticles = latestArticles.map((art) => art.toJSON());

  let sent = 0;
  let failed = 0;

  for (const channel of activeChannels) {
    try {
      const interests =
        channel.user && Array.isArray(channel.user.interests)
          ? channel.user.interests
          : [];
      const ranked = [...plainArticles]
        .sort(
          (a, b) =>
            scoreArticleForUser(b, interests).score -
            scoreArticleForUser(a, interests).score
        )
        .slice(0, 5);

      const message = formatBriefingText(ranked, channel.user ? channel.user.nama : "");
      await sendToChannel(channel, message);
      await channel.update({ last_sent_at: new Date() });
      sent += 1;
    } catch (err) {
      failed += 1;
    }
  }

  return {
    totalChannels: activeChannels.length,
    sent,
    failed
  };
}

module.exports = {
  formatBriefingText,
  sendToChannel,
  dispatchMorningBriefings
};
