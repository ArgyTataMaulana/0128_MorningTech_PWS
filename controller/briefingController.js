const { Op } = require("sequelize");
const db = require("../models");
const { generateMorningBriefingWithGroq } = require("../services/groqService");
const { scoreArticleForUser } = require("../utils/relevanceScorer");
const { sendSuccess, sendError } = require("../utils/response");

async function generateBriefing(req, res, next) {
  try {
    const hoursWindow = Math.min(Math.max(Number(req.body && req.body.hours) || 72, 12), 168);
    const sinceDate = new Date(Date.now() - hoursWindow * 60 * 60 * 1000);

    const [userRecord, recentArticles] = await Promise.all([
      db.User.findByPk(req.user.id, { attributes: ["id", "interests"] }),
      db.Article.findAll({
        where: { published_at: { [Op.gte]: sinceDate } },
        include: [{ model: db.Source, as: "source", attributes: ["id", "name"] }],
        order: [["published_at", "DESC"]],
        limit: 30
      })
    ]);

    let candidates = recentArticles;
    if (candidates.length < 5) {
      candidates = await db.Article.findAll({
        include: [{ model: db.Source, as: "source", attributes: ["id", "name"] }],
        order: [["published_at", "DESC"]],
        limit: 15
      });
    }

    if (candidates.length === 0) {
      return sendError(
        res,
        404,
        "Belum ada artikel di database. Jalankan POST /api/articles/sync terlebih dahulu."
      );
    }

    const interests =
      userRecord && Array.isArray(userRecord.interests) ? userRecord.interests : [];

    const ranked = [...candidates]
      .map((art) => {
        const plain = art.toJSON();
        const rel = scoreArticleForUser(plain, interests);
        return { ...plain, _score: rel.score };
      })
      .sort(
        (a, b) =>
          b._score - a._score ||
          new Date(b.published_at).getTime() - new Date(a.published_at).getTime()
      )
      .slice(0, 12);

    const briefing = await generateMorningBriefingWithGroq(ranked, interests);

    return sendSuccess(res, 200, "Morning Briefing eksekutif berhasil dibuat.", {
      generatedAt: new Date().toISOString(),
      hoursWindow,
      interestsUsed: interests,
      articlesAnalyzed: ranked.length,
      ...briefing
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  generateBriefing
};
