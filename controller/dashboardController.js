const { Op } = require("sequelize");
const db = require("../models");
const { sendSuccess } = require("../utils/response");

async function getSummary(req, res, next) {
  try {
    const userId = req.user.id;
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [
      articlesToday,
      totalArticles,
      sources,
      userAnalyses,
      totalBookmarks,
      unreadBookmarks,
      totalCollections,
      totalChatSessions,
      highImpactHighlights
    ] = await Promise.all([
      db.Article.count({
        where: {
          [Op.or]: [
            { published_at: { [Op.gte]: startOfToday } },
            { created_at: { [Op.gte]: startOfToday } }
          ]
        }
      }),
      db.Article.count(),
      db.Source.findAll({
        where: {
          [Op.or]: [{ user_id: null }, { user_id: userId }]
        },
        attributes: ["id", "name", "type", "is_active", "last_synced_at"],
        order: [["id", "ASC"]]
      }),
      db.Analysis.findAll({
        where: { user_id: userId },
        attributes: ["id", "sentiment", "impact_level"]
      }),
      db.Bookmark.count({ where: { user_id: userId } }),
      db.Bookmark.count({ where: { user_id: userId, is_read: false } }),
      db.Collection.count({ where: { user_id: userId } }),
      db.ChatSession.count({ where: { user_id: userId } }),
      db.Analysis.findAll({
        where: { user_id: userId, impact_level: "high" },
        include: [
          {
            model: db.Article,
            as: "article",
            attributes: ["id", "title", "url", "published_at"],
            include: [
              {
                model: db.Source,
                as: "source",
                attributes: ["id", "name"]
              }
            ]
          }
        ],
        order: [["created_at", "DESC"]],
        limit: 5
      })
    ]);

    const sentimentBreakdown = { positive: 0, neutral: 0, negative: 0 };
    const impactBreakdown = { high: 0, medium: 0, low: 0 };

    for (const item of userAnalyses) {
      if (sentimentBreakdown[item.sentiment] !== undefined) {
        sentimentBreakdown[item.sentiment] += 1;
      }
      if (impactBreakdown[item.impact_level] !== undefined) {
        impactBreakdown[item.impact_level] += 1;
      }
    }

    const sourceBreakdown = await Promise.all(
      sources.map(async (src) => {
        const articleCount = await db.Article.count({
          where: { source_id: src.id }
        });
        return {
          sourceId: src.id,
          name: src.name,
          type: src.type,
          isActive: src.is_active,
          articleCount
        };
      })
    );

    const lastSyncedAt = sources.reduce((latest, src) => {
      if (!src.last_synced_at) return latest;
      const t = new Date(src.last_synced_at);
      return !latest || t > latest ? t : latest;
    }, null);

    return sendSuccess(res, 200, "Ringkasan dashboard berhasil diambil.", {
      articlesToday,
      totalArticles,
      totalSources: sources.length,
      totalAnalyses: userAnalyses.length,
      unreadBookmarks,
      totalBookmarks,
      totalCollections,
      totalChatSessions,
      lastSyncedAt,
      sentimentBreakdown,
      impactBreakdown,
      sourceBreakdown,
      highImpactHighlights
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getSummary
};
