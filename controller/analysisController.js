const { Op } = require("sequelize");
const db = require("../models");
const { analyzeArticleWithGroq } = require("../services/groqService");
const { sendSuccess, sendError, parsePositiveInt } = require("../utils/response");
const { exportAnalysesToMarkdown } = require("../utils/markdownExporter");

const VALID_SENTIMENTS = ["positive", "neutral", "negative"];
const VALID_IMPACTS = ["low", "medium", "high"];

async function create(req, res, next) {
  try {
    const articleId = parsePositiveInt(req.body.article_id, null);
    const userNote =
      typeof req.body.user_note === "string" ? req.body.user_note.trim() : null;
    const forceRefresh = req.body.force_refresh === true;

    if (!articleId) {
      return sendError(res, 400, "Field article_id wajib diisi dengan angka valid.");
    }

    const article = await db.Article.findByPk(articleId, {
      include: [{ model: db.Source, as: "source", attributes: ["id", "name"] }]
    });

    if (!article) {
      return sendError(res, 404, "Artikel tidak ditemukan.");
    }

    let aiResult = null;
    let cached = false;

    if (!forceRefresh) {
      const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const recentAnalysis = await db.Analysis.findOne({
        where: {
          article_id: article.id,
          created_at: { [Op.gte]: since24h }
        },
        order: [["created_at", "DESC"]]
      });

      if (recentAnalysis) {
        aiResult = {
          summary_id: recentAnalysis.summary_id,
          sentiment: recentAnalysis.sentiment,
          impact_level: recentAnalysis.impact_level,
          key_points: recentAnalysis.key_points,
          model_used: recentAnalysis.model_used
        };
        cached = true;
      }
    }

    if (!aiResult) {
      aiResult = await analyzeArticleWithGroq(article);
    }

    const analysis = await db.Analysis.create({
      user_id: req.user.id,
      article_id: article.id,
      summary_id: aiResult.summary_id,
      sentiment: aiResult.sentiment,
      impact_level: aiResult.impact_level,
      key_points: aiResult.key_points,
      user_note: userNote,
      model_used: aiResult.model_used
    });

    const fullAnalysis = await db.Analysis.findByPk(analysis.id, {
      include: [
        {
          model: db.Article,
          as: "article",
          include: [{ model: db.Source, as: "source", attributes: ["id", "name"] }]
        }
      ]
    });

    return sendSuccess(
      res,
      201,
      cached
        ? "Analisis berita dibuat dari cache AI 24 jam terakhir."
        : "Analisis berita dengan Groq AI berhasil dibuat.",
      fullAnalysis,
      { cached }
    );
  } catch (err) {
    return next(err);
  }
}

async function getAll(req, res, next) {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const sentiment =
      typeof req.query.sentiment === "string" ? req.query.sentiment.trim().toLowerCase() : "";
    const impactLevel =
      typeof req.query.impact_level === "string"
        ? req.query.impact_level.trim().toLowerCase()
        : "";
    const articleId = parsePositiveInt(req.query.article_id, null);

    const where = { user_id: req.user.id };

    if (sentiment && VALID_SENTIMENTS.includes(sentiment)) {
      where.sentiment = sentiment;
    }

    if (impactLevel && VALID_IMPACTS.includes(impactLevel)) {
      where.impact_level = impactLevel;
    }

    if (articleId) {
      where.article_id = articleId;
    }

    if (q) {
      where[Op.or] = [
        { summary_id: { [Op.iLike]: `%${q}%` } },
        { user_note: { [Op.iLike]: `%${q}%` } },
        { "$article.title$": { [Op.iLike]: `%${q}%` } }
      ];
    }

    const analyses = await db.Analysis.findAll({
      where,
      include: [
        {
          model: db.Article,
          as: "article",
          required: true,
          include: [{ model: db.Source, as: "source", attributes: ["id", "name"] }]
        }
      ],
      order: [["created_at", "DESC"]]
    });

    return sendSuccess(res, 200, "Daftar analisis berita berhasil diambil.", analyses, {
      total: analyses.length
    });
  } catch (err) {
    return next(err);
  }
}

async function getById(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, null);
    if (!id) {
      return sendError(res, 400, "Parameter ID analisis tidak valid.");
    }

    const analysis = await db.Analysis.findByPk(id, {
      include: [
        {
          model: db.Article,
          as: "article",
          include: [{ model: db.Source, as: "source", attributes: ["id", "name"] }]
        }
      ]
    });

    if (!analysis) {
      return sendError(res, 404, "Analisis tidak ditemukan.");
    }

    if (analysis.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin mengakses analisis ini.");
    }

    return sendSuccess(res, 200, "Detail analisis berhasil diambil.", analysis);
  } catch (err) {
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, null);
    if (!id) {
      return sendError(res, 400, "Parameter ID analisis tidak valid.");
    }

    const analysis = await db.Analysis.findByPk(id, {
      include: [{ model: db.Article, as: "article" }]
    });

    if (!analysis) {
      return sendError(res, 404, "Analisis tidak ditemukan.");
    }

    if (analysis.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin mengubah analisis ini.");
    }

    const updates = {};

    if (req.body.user_note !== undefined) {
      updates.user_note =
        typeof req.body.user_note === "string" ? req.body.user_note.trim() : null;
    }

    if (req.body.reanalyze === true && analysis.article) {
      const aiResult = await analyzeArticleWithGroq(analysis.article);
      updates.summary_id = aiResult.summary_id;
      updates.sentiment = aiResult.sentiment;
      updates.impact_level = aiResult.impact_level;
      updates.key_points = aiResult.key_points;
      updates.model_used = aiResult.model_used;
    }

    await analysis.update(updates);

    const refreshed = await db.Analysis.findByPk(id, {
      include: [
        {
          model: db.Article,
          as: "article",
          include: [{ model: db.Source, as: "source", attributes: ["id", "name"] }]
        }
      ]
    });

    return sendSuccess(res, 200, "Analisis berhasil diperbarui.", refreshed);
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, null);
    if (!id) {
      return sendError(res, 400, "Parameter ID analisis tidak valid.");
    }

    const analysis = await db.Analysis.findByPk(id);
    if (!analysis) {
      return sendError(res, 404, "Analisis tidak ditemukan.");
    }

    if (analysis.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin menghapus analisis ini.");
    }

    await analysis.destroy();
    return sendSuccess(res, 200, "Analisis berhasil dihapus.");
  } catch (err) {
    return next(err);
  }
}

async function exportAnalyses(req, res, next) {
  try {
    const analyses = await db.Analysis.findAll({
      where: { user_id: req.user.id },
      include: [
        {
          model: db.Article,
          as: "article",
          include: [{ model: db.Source, as: "source", attributes: ["id", "name"] }]
        }
      ],
      order: [["created_at", "DESC"]]
    });

    const format =
      typeof req.query.format === "string" ? req.query.format.trim().toLowerCase() : "md";

    if (format === "json") {
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="morningtech-analyses.json"'
      );
      return sendSuccess(res, 200, "Analisis berhasil diekspor (JSON).", analyses, {
        total: analyses.length
      });
    }

    const markdown = exportAnalysesToMarkdown(analyses);
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="morningtech-analyses.md"');
    return res.status(200).send(markdown);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  create,
  getAll,
  getById,
  update,
  remove,
  exportAnalyses
};
