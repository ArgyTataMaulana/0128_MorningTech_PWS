const { Op, Sequelize } = require("sequelize");
const db = require("../models");
const { chatWithGroq, chatWithGroqStream } = require("../services/groqService");
const { scoreArticleForUser } = require("../utils/relevanceScorer");
const { sendSuccess, sendError, parsePositiveInt } = require("../utils/response");

async function selectContextArticles(userMessage, focusArticleId = null, userInterests = []) {
  const collected = [];
  const seenIds = new Set();

  if (focusArticleId) {
    const focused = await db.Article.findByPk(focusArticleId, {
      include: [{ model: db.Source, as: "source", attributes: ["id", "name"] }]
    });
    if (focused) {
      collected.push(focused);
      seenIds.add(focused.id);
    }
  }

  const trimmedQuery = String(userMessage || "").trim();
  if (trimmedQuery.length >= 3) {
    try {
      const escapedQuery = db.sequelize.escape(trimmedQuery);
      const tsvectorExpr =
        "to_tsvector('simple', coalesce(\"Article\".\"title\", '') || ' ' || coalesce(\"Article\".\"summary\", '') || ' ' || coalesce(\"Article\".\"author\", ''))";
      const tsqueryExpr = `plainto_tsquery('simple', ${escapedQuery})`;

      const ftsMatches = await db.Article.findAll({
        where: Sequelize.literal(`${tsvectorExpr} @@ ${tsqueryExpr}`),
        include: [{ model: db.Source, as: "source", attributes: ["id", "name"] }],
        order: [
          [Sequelize.literal(`ts_rank(${tsvectorExpr}, ${tsqueryExpr})`), "DESC"],
          ["published_at", "DESC"]
        ],
        limit: 8
      });

      for (const art of ftsMatches) {
        if (!seenIds.has(art.id)) {
          collected.push(art);
          seenIds.add(art.id);
        }
      }
    } catch (err) {
      // Fallback safely to ILIKE keyword retrieval below
    }
  }

  const keywords = trimmedQuery
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .slice(0, 5);

  if (collected.length < 6 && keywords.length > 0) {
    const keywordMatches = await db.Article.findAll({
      where: {
        [Op.or]: keywords.flatMap((kw) => [
          { title: { [Op.iLike]: `%${kw}%` } },
          { summary: { [Op.iLike]: `%${kw}%` } }
        ])
      },
      include: [{ model: db.Source, as: "source", attributes: ["id", "name"] }],
      order: [["published_at", "DESC"]],
      limit: 6
    });

    for (const art of keywordMatches) {
      if (!seenIds.has(art.id)) {
        collected.push(art);
        seenIds.add(art.id);
      }
    }
  }

  if (collected.length < 12) {
    const latest = await db.Article.findAll({
      include: [{ model: db.Source, as: "source", attributes: ["id", "name"] }],
      order: [
        ["published_at", "DESC"],
        ["id", "DESC"]
      ],
      limit: 20
    });

    const rankedLatest =
      Array.isArray(userInterests) && userInterests.length > 0
        ? [...latest].sort(
            (a, b) =>
              scoreArticleForUser(b, userInterests).score -
              scoreArticleForUser(a, userInterests).score
          )
        : latest;

    for (const art of rankedLatest) {
      if (collected.length >= 12) break;
      if (!seenIds.has(art.id)) {
        collected.push(art);
        seenIds.add(art.id);
      }
    }
  }

  return collected;
}

async function createSession(req, res, next) {
  try {
    const rawTitle = req.body && typeof req.body.title === "string" ? req.body.title.trim() : "";
    const title = rawTitle || "Briefing Pagi";

    const session = await db.ChatSession.create({
      user_id: req.user.id,
      title: title.slice(0, 160)
    });

    return sendSuccess(res, 201, "Sesi chat baru berhasil dibuat.", session);
  } catch (err) {
    return next(err);
  }
}

async function getAllSessions(req, res, next) {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";

    const sessions = await db.ChatSession.findAll({
      where: { user_id: req.user.id },
      include: [
        {
          model: db.ChatMessage,
          as: "messages",
          attributes: ["id", "sender", "content", "createdAt"],
          separate: true,
          order: [["created_at", "ASC"]]
        }
      ],
      order: [["updated_at", "DESC"]]
    });

    let formatted = sessions.map((s) => {
      const plain = s.toJSON();
      const msgs = plain.messages || [];
      const lastMsg = msgs.length > 0 ? msgs[msgs.length - 1] : null;
      return {
        id: plain.id,
        user_id: plain.user_id,
        title: plain.title,
        message_count: msgs.length,
        last_message_preview: lastMsg ? lastMsg.content.slice(0, 120) : null,
        createdAt: plain.createdAt,
        updatedAt: plain.updatedAt,
        _allText: `${plain.title} ${msgs.map((m) => m.content).join(" ")}`.toLowerCase()
      };
    });

    if (q) {
      const lowerQ = q.toLowerCase();
      formatted = formatted.filter((s) => s._allText.includes(lowerQ));
    }

    const result = formatted.map(({ _allText, ...clean }) => clean);

    return sendSuccess(res, 200, "Daftar sesi chat berhasil diambil.", result, {
      total: result.length
    });
  } catch (err) {
    return next(err);
  }
}

async function getSessionById(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, null);
    if (!id) {
      return sendError(res, 400, "Parameter ID sesi chat tidak valid.");
    }

    const session = await db.ChatSession.findByPk(id, {
      include: [
        {
          model: db.ChatMessage,
          as: "messages",
          separate: true,
          order: [["created_at", "ASC"]]
        }
      ]
    });

    if (!session) {
      return sendError(res, 404, "Sesi chat tidak ditemukan.");
    }

    if (session.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin mengakses sesi chat ini.");
    }

    return sendSuccess(res, 200, "Detail sesi chat berhasil diambil.", session);
  } catch (err) {
    return next(err);
  }
}

async function updateSession(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, null);
    if (!id) {
      return sendError(res, 400, "Parameter ID sesi chat tidak valid.");
    }

    const title = typeof req.body.title === "string" ? req.body.title.trim() : "";
    if (!title) {
      return sendError(res, 400, "Judul sesi chat wajib diisi.");
    }

    const session = await db.ChatSession.findByPk(id);
    if (!session) {
      return sendError(res, 404, "Sesi chat tidak ditemukan.");
    }

    if (session.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin mengubah sesi chat ini.");
    }

    await session.update({ title: title.slice(0, 160) });
    return sendSuccess(res, 200, "Judul sesi chat berhasil diperbarui.", session);
  } catch (err) {
    return next(err);
  }
}

async function deleteSession(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, null);
    if (!id) {
      return sendError(res, 400, "Parameter ID sesi chat tidak valid.");
    }

    const session = await db.ChatSession.findByPk(id);
    if (!session) {
      return sendError(res, 404, "Sesi chat tidak ditemukan.");
    }

    if (session.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin menghapus sesi chat ini.");
    }

    await session.destroy();
    return sendSuccess(res, 200, "Sesi chat berhasil dihapus.");
  } catch (err) {
    return next(err);
  }
}

async function sendMessage(req, res, next) {
  try {
    const sessionId = parsePositiveInt(req.params.id, null);
    if (!sessionId) {
      return sendError(res, 400, "Parameter ID sesi chat tidak valid.");
    }

    const messageText =
      typeof req.body.message === "string" ? req.body.message.trim() : "";
    const focusArticleId =
      req.body.article_id !== undefined && req.body.article_id !== null
        ? parsePositiveInt(req.body.article_id, null)
        : null;

    if (!messageText) {
      return sendError(res, 400, "Pesan pertanyaan tidak boleh kosong.");
    }

    const session = await db.ChatSession.findByPk(sessionId);
    if (!session) {
      return sendError(res, 404, "Sesi chat tidak ditemukan.");
    }

    if (session.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin mengirim pesan pada sesi ini.");
    }

    const userRecord = await db.User.findByPk(req.user.id, {
      attributes: ["id", "interests"]
    });
    const userInterests =
      userRecord && Array.isArray(userRecord.interests) ? userRecord.interests : [];

    const [historyMessages, contextArticles] = await Promise.all([
      db.ChatMessage.findAll({
        where: { session_id: session.id },
        order: [["created_at", "ASC"]]
      }),
      selectContextArticles(messageText, focusArticleId, userInterests)
    ]);

    const groqResult = await chatWithGroq({
      userMessage: messageText,
      historyMessages,
      contextArticles
    });

    const userMsg = await db.ChatMessage.create({
      session_id: session.id,
      sender: "user",
      content: messageText,
      referenced_article_ids: focusArticleId ? [focusArticleId] : []
    });

    const assistantMsg = await db.ChatMessage.create({
      session_id: session.id,
      sender: "assistant",
      content: groqResult.reply,
      referenced_article_ids: groqResult.referencedArticleIds
    });

    if (historyMessages.length === 0 && session.title === "Briefing Pagi") {
      const autoTitle = messageText.slice(0, 60);
      await session.update({ title: autoTitle });
    } else {
      session.changed("updatedAt", true);
      await session.save();
    }

    const referencedArticles = contextArticles
      .filter((a) => groqResult.referencedArticleIds.includes(a.id))
      .map((a) => ({
        id: a.id,
        title: a.title,
        url: a.url,
        source: a.source ? a.source.name : null
      }));

    return sendSuccess(res, 201, "Pesan berhasil diproses oleh Groq AI.", {
      session,
      userMessage: userMsg,
      assistantMessage: assistantMsg,
      model: groqResult.model,
      referencedArticles
    });
  } catch (err) {
    return next(err);
  }
}

async function sendMessageStream(req, res, next) {
  try {
    const sessionId = parsePositiveInt(req.params.id, null);
    if (!sessionId) {
      return sendError(res, 400, "Parameter ID sesi chat tidak valid.");
    }

    const messageText =
      typeof req.body.message === "string" ? req.body.message.trim() : "";
    const focusArticleId =
      req.body.article_id !== undefined && req.body.article_id !== null
        ? parsePositiveInt(req.body.article_id, null)
        : null;

    if (!messageText) {
      return sendError(res, 400, "Pesan pertanyaan tidak boleh kosong.");
    }

    const session = await db.ChatSession.findByPk(sessionId);
    if (!session) {
      return sendError(res, 404, "Sesi chat tidak ditemukan.");
    }

    if (session.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin mengirim pesan pada sesi ini.");
    }

    const userRecord = await db.User.findByPk(req.user.id, {
      attributes: ["id", "interests"]
    });
    const userInterests =
      userRecord && Array.isArray(userRecord.interests) ? userRecord.interests : [];

    const [historyMessages, contextArticles] = await Promise.all([
      db.ChatMessage.findAll({
        where: { session_id: session.id },
        order: [["created_at", "ASC"]]
      }),
      selectContextArticles(messageText, focusArticleId, userInterests)
    ]);

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    if (typeof res.flushHeaders === "function") {
      res.flushHeaders();
    }

    const writeEvent = (eventName, payload) => {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const groqResult = await chatWithGroqStream({
        userMessage: messageText,
        historyMessages,
        contextArticles,
        onDelta(delta) {
          writeEvent("chunk", { delta });
        }
      });

      const userMsg = await db.ChatMessage.create({
        session_id: session.id,
        sender: "user",
        content: messageText,
        referenced_article_ids: focusArticleId ? [focusArticleId] : []
      });

      const assistantMsg = await db.ChatMessage.create({
        session_id: session.id,
        sender: "assistant",
        content: groqResult.reply,
        referenced_article_ids: groqResult.referencedArticleIds
      });

      if (historyMessages.length === 0 && session.title === "Briefing Pagi") {
        await session.update({ title: messageText.slice(0, 60) });
      } else {
        session.changed("updatedAt", true);
        await session.save();
      }

      const referencedArticles = contextArticles
        .filter((a) => groqResult.referencedArticleIds.includes(a.id))
        .map((a) => ({
          id: a.id,
          title: a.title,
          url: a.url,
          source: a.source ? a.source.name : null
        }));

      writeEvent("done", {
        session,
        userMessage: userMsg,
        assistantMessage: assistantMsg,
        model: groqResult.model,
        referencedArticles
      });
      return res.end();
    } catch (streamErr) {
      writeEvent("error", {
        message: streamErr.message || "Gagal memproses stream Groq AI."
      });
      return res.end();
    }
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createSession,
  getAllSessions,
  getSessionById,
  updateSession,
  deleteSession,
  sendMessage,
  sendMessageStream
};
