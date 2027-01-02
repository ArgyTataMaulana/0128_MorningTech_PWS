const crypto = require("crypto");
const { Op, Sequelize } = require("sequelize");
const db = require("../models");
const { syncNewsArticles } = require("../services/newsSyncService");
const { dispatchMorningBriefings } = require("../services/notificationService");
const { sendSuccess, sendError, parsePositiveInt } = require("../utils/response");
const { sendCachedSuccess } = require("../utils/httpCache");
const { scoreArticleForUser } = require("../utils/relevanceScorer");

async function getAll(req, res, next) {
  try {
    let syncInfo = null;
    if (req.query.autosync !== "false") {
      try {
        syncInfo = await syncNewsArticles({ force: false });
      } catch (err) {
        syncInfo = { skipped: true, reason: "sync_failed", error: err.message };
      }
    }

    const page = parsePositiveInt(req.query.page, 1);
    const limit = Math.min(parsePositiveInt(req.query.limit, 12), 50);
    const offset = (page - 1) * limit;
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const tag = typeof req.query.tag === "string" ? req.query.tag.trim().toLowerCase() : "";
    const mode = typeof req.query.mode === "string" ? req.query.mode.trim().toLowerCase() : "latest";
    const sourceId = parsePositiveInt(req.query.source_id, null);

    const where = {};
    const andConditions = [];

    if (sourceId) {
      where.source_id = sourceId;
    }

    const order = [];

    if (q) {
      const escapedQ = db.sequelize.escape(q);
      const tsvectorExpr =
        "to_tsvector('simple', coalesce(\"Article\".\"title\", '') || ' ' || coalesce(\"Article\".\"summary\", '') || ' ' || coalesce(\"Article\".\"author\", ''))";
      const tsqueryExpr = `plainto_tsquery('simple', ${escapedQ})`;

      andConditions.push({
        [Op.or]: [
          Sequelize.literal(`${tsvectorExpr} @@ ${tsqueryExpr}`),
          { title: { [Op.iLike]: `%${q}%` } },
          { summary: { [Op.iLike]: `%${q}%` } },
          { author: { [Op.iLike]: `%${q}%` } }
        ]
      });

      order.push([Sequelize.literal(`ts_rank(${tsvectorExpr}, ${tsqueryExpr})`), "DESC"]);
    }

    if (tag) {
      andConditions.push(
        Sequelize.where(Sequelize.cast(Sequelize.col("Article.tags"), "TEXT"), {
          [Op.iLike]: `%${tag}%`
        })
      );
    }

    if (andConditions.length > 0) {
      where[Op.and] = andConditions;
    }

    order.push(["published_at", "DESC"], ["id", "DESC"]);

    const { count, rows } = await db.Article.findAndCountAll({
      where,
      include: [
        {
          model: db.Source,
          as: "source",
          attributes: ["id", "name", "type", "last_synced_at"]
        }
      ],
      order,
      limit,
      offset
    });

    let bookmarkByArticle = new Map();
    let analysisByArticle = new Map();
    let userInterests = [];

    if (req.user && rows.length > 0) {
      const articleIds = rows.map((r) => r.id);
      const [bookmarks, analyses, userRecord] = await Promise.all([
        db.Bookmark.findAll({
          where: { user_id: req.user.id, article_id: articleIds }
        }),
        db.Analysis.findAll({
          where: { user_id: req.user.id, article_id: articleIds },
          order: [["created_at", "DESC"]]
        }),
        db.User.findByPk(req.user.id, {
          attributes: ["id", "interests"]
        })
      ]);

      userInterests =
        userRecord && Array.isArray(userRecord.interests) ? userRecord.interests : [];
      bookmarkByArticle = new Map(bookmarks.map((b) => [b.article_id, b]));
      for (const a of analyses) {
        if (!analysisByArticle.has(a.article_id)) {
          analysisByArticle.set(a.article_id, a);
        }
      }
    }

    const enriched = rows.map((article) => {
      const plain = article.toJSON();
      const bm = bookmarkByArticle.get(article.id) || null;
      const analysis = analysisByArticle.get(article.id) || null;
      const relevance = scoreArticleForUser(plain, userInterests);
      return {
        ...plain,
        relevance_score: relevance.score,
        matched_interests: relevance.matchedInterests,
        user_bookmark: bm
          ? { id: bm.id, collection_id: bm.collection_id, is_read: bm.is_read, note: bm.note }
          : null,
        latest_analysis: analysis
          ? {
              id: analysis.id,
              summary_id: analysis.summary_id,
              sentiment: analysis.sentiment,
              impact_level: analysis.impact_level,
              key_points: analysis.key_points,
              user_note: analysis.user_note,
              model_used: analysis.model_used
            }
          : null
      };
    });

    if (mode === "for_you") {
      enriched.sort(
        (a, b) =>
          b.relevance_score - a.relevance_score ||
          new Date(b.published_at).getTime() - new Date(a.published_at).getTime()
      );
    }

    const latestSource = await db.Source.findOne({
      where: { last_synced_at: { [Op.ne]: null } },
      order: [["last_synced_at", "DESC"]],
      attributes: ["last_synced_at"]
    });

    return sendCachedSuccess(
      req,
      res,
      200,
      "Daftar berita IT berhasil diambil.",
      enriched,
      {
        page,
        limit,
        mode: mode === "for_you" ? "for_you" : "latest",
        total: count,
        totalPages: Math.ceil(count / limit) || 1,
        lastSyncedAt: latestSource ? latestSource.last_synced_at : null,
        autoSync: syncInfo ? { skipped: syncInfo.skipped, added: syncInfo.added || 0 } : null
      },
      {
        isPrivate: Boolean(req.user),
        maxAgeSeconds: req.user ? 30 : 60
      }
    );
  } catch (err) {
    return next(err);
  }
}

async function getById(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, null);
    if (!id) {
      return sendError(res, 400, "Parameter ID artikel tidak valid.");
    }

    const article = await db.Article.findByPk(id, {
      include: [
        {
          model: db.Source,
          as: "source",
          attributes: ["id", "name", "type", "url"]
        }
      ]
    });

    if (!article) {
      return sendError(res, 404, "Artikel tidak ditemukan.");
    }

    const plain = article.toJSON();

    if (req.user) {
      const [analyses, bookmark] = await Promise.all([
        db.Analysis.findAll({
          where: { user_id: req.user.id, article_id: id },
          order: [["created_at", "DESC"]]
        }),
        db.Bookmark.findOne({
          where: { user_id: req.user.id, article_id: id }
        })
      ]);
      plain.analyses = analyses;
      plain.user_bookmark = bookmark;
    }

    return sendSuccess(res, 200, "Detail artikel berhasil diambil.", plain);
  } catch (err) {
    return next(err);
  }
}

async function sync(req, res, next) {
  try {
    const result = await syncNewsArticles({ force: true });
    return sendSuccess(res, 200, "Sinkronisasi berita IT selesai.", result);
  } catch (err) {
    return next(err);
  }
}

async function cronSync(req, res, next) {
  try {
    const expectedSecret = process.env.CRON_SECRET;
    if (!expectedSecret && process.env.NODE_ENV === "production") {
      return sendError(res, 503, "CRON_SECRET belum dikonfigurasi pada server production.");
    }

    if (expectedSecret) {
      const authHeader = String(req.headers.authorization || "");
      const expectedHeader = `Bearer ${expectedSecret}`;
      const providedBuf = Buffer.from(authHeader);
      const expectedBuf = Buffer.from(expectedHeader);
      if (
        providedBuf.length !== expectedBuf.length ||
        !crypto.timingSafeEqual(providedBuf, expectedBuf)
      ) {
        return sendError(res, 401, "Cron secret tidak valid.");
      }
    }

    const result = await syncNewsArticles({ force: true });
    let notificationSummary = null;
    if (req.query.notify !== "false") {
      try {
        notificationSummary = await dispatchMorningBriefings();
      } catch (err) {
        notificationSummary = { error: err.message };
      }
    }

    return sendSuccess(res, 200, "Cron sinkronisasi berita harian selesai.", {
      ...result,
      notifications: notificationSummary
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getAll,
  getById,
  sync,
  cronSync
};
