const crypto = require("crypto");
const { Op } = require("sequelize");
const db = require("../models");
const { sendSuccess, sendError, parsePositiveInt } = require("../utils/response");
const { exportCollectionToMarkdown } = require("../utils/markdownExporter");

function generateShareSlug(name) {
  const base = String(name || "digest")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const suffix = crypto.randomBytes(4).toString("hex");
  return `${base || "digest"}-${suffix}`;
}

async function create(req, res, next) {
  try {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    const description =
      typeof req.body.description === "string" ? req.body.description.trim() : null;
    const isPublic = req.body.is_public === true;

    if (!name) {
      return sendError(res, 400, "Nama koleksi wajib diisi.");
    }

    const collection = await db.Collection.create({
      user_id: req.user.id,
      name,
      description,
      is_public: isPublic,
      share_slug: isPublic ? generateShareSlug(name) : null
    });

    return sendSuccess(res, 201, "Koleksi bacaan berhasil dibuat.", collection);
  } catch (err) {
    return next(err);
  }
}

async function getAll(req, res, next) {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const where = { user_id: req.user.id };

    if (q) {
      where[Op.or] = [
        { name: { [Op.iLike]: `%${q}%` } },
        { description: { [Op.iLike]: `%${q}%` } }
      ];
    }

    const collections = await db.Collection.findAll({
      where,
      include: [
        {
          model: db.Bookmark,
          as: "bookmarks",
          attributes: ["id"]
        }
      ],
      order: [["created_at", "DESC"]]
    });

    const formatted = collections.map((col) => {
      const plain = col.toJSON();
      return {
        id: plain.id,
        user_id: plain.user_id,
        name: plain.name,
        description: plain.description,
        is_public: Boolean(plain.is_public),
        share_slug: plain.share_slug || null,
        bookmark_count: plain.bookmarks ? plain.bookmarks.length : 0,
        createdAt: plain.createdAt,
        updatedAt: plain.updatedAt
      };
    });

    return sendSuccess(res, 200, "Daftar koleksi berhasil diambil.", formatted, {
      total: formatted.length
    });
  } catch (err) {
    return next(err);
  }
}

async function getById(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, null);
    if (!id) {
      return sendError(res, 400, "Parameter ID koleksi tidak valid.");
    }

    const collection = await db.Collection.findByPk(id, {
      include: [
        {
          model: db.Bookmark,
          as: "bookmarks",
          include: [
            {
              model: db.Article,
              as: "article",
              include: [{ model: db.Source, as: "source", attributes: ["id", "name"] }]
            }
          ]
        }
      ]
    });

    if (!collection) {
      return sendError(res, 404, "Koleksi tidak ditemukan.");
    }

    if (collection.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin mengakses koleksi ini.");
    }

    return sendSuccess(res, 200, "Detail koleksi berhasil diambil.", collection);
  } catch (err) {
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, null);
    if (!id) {
      return sendError(res, 400, "Parameter ID koleksi tidak valid.");
    }

    const collection = await db.Collection.findByPk(id);
    if (!collection) {
      return sendError(res, 404, "Koleksi tidak ditemukan.");
    }

    if (collection.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin mengubah koleksi ini.");
    }

    const updates = {};
    if (req.body.name !== undefined) {
      const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
      if (!name) return sendError(res, 400, "Nama koleksi tidak boleh kosong.");
      updates.name = name;
    }

    if (req.body.description !== undefined) {
      updates.description =
        typeof req.body.description === "string" ? req.body.description.trim() : null;
    }

    if (req.body.is_public !== undefined) {
      if (typeof req.body.is_public !== "boolean") {
        return sendError(res, 400, "Field is_public harus berupa boolean.");
      }
      updates.is_public = req.body.is_public;
      if (req.body.is_public && !collection.share_slug) {
        updates.share_slug = generateShareSlug(updates.name || collection.name);
      }
    }

    await collection.update(updates);
    return sendSuccess(res, 200, "Koleksi berhasil diperbarui.", collection);
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, null);
    if (!id) {
      return sendError(res, 400, "Parameter ID koleksi tidak valid.");
    }

    const collection = await db.Collection.findByPk(id);
    if (!collection) {
      return sendError(res, 404, "Koleksi tidak ditemukan.");
    }

    if (collection.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin menghapus koleksi ini.");
    }

    await collection.destroy();
    return sendSuccess(res, 200, "Koleksi berhasil dihapus.");
  } catch (err) {
    return next(err);
  }
}

async function getPublicBySlug(req, res, next) {
  try {
    const slug = typeof req.params.slug === "string" ? req.params.slug.trim() : "";
    if (!slug) {
      return sendError(res, 400, "Slug koleksi publik tidak valid.");
    }

    const collection = await db.Collection.findOne({
      where: { share_slug: slug, is_public: true },
      include: [
        {
          model: db.User,
          as: "user",
          attributes: ["id", "nama"]
        },
        {
          model: db.Bookmark,
          as: "bookmarks",
          include: [
            {
              model: db.Article,
              as: "article",
              include: [{ model: db.Source, as: "source", attributes: ["id", "name"] }]
            }
          ]
        }
      ]
    });

    if (!collection) {
      return sendError(res, 404, "Digest koleksi publik tidak ditemukan.");
    }

    const plain = collection.toJSON();
    const articleIds = (plain.bookmarks || [])
      .map((bm) => bm.article && bm.article.id)
      .filter(Boolean);

    const analysisByArticle = new Map();
    if (articleIds.length > 0) {
      const analyses = await db.Analysis.findAll({
        where: { user_id: collection.user_id, article_id: articleIds },
        order: [["created_at", "DESC"]]
      });
      for (const item of analyses) {
        if (!analysisByArticle.has(item.article_id)) {
          analysisByArticle.set(item.article_id, {
            summary_id: item.summary_id,
            sentiment: item.sentiment,
            impact_level: item.impact_level,
            key_points: item.key_points
          });
        }
      }
    }

    return sendSuccess(res, 200, "Digest koleksi publik berhasil diambil.", {
      id: plain.id,
      name: plain.name,
      description: plain.description,
      share_slug: plain.share_slug,
      curator: plain.user ? plain.user.nama : "MorningTech Curator",
      updatedAt: plain.updatedAt,
      items: (plain.bookmarks || [])
        .filter((bm) => bm.article)
        .map((bm) => ({
          note: bm.note,
          article: bm.article,
          analysis: analysisByArticle.get(bm.article.id) || null
        }))
    });
  } catch (err) {
    return next(err);
  }
}

async function exportCollection(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, null);
    if (!id) {
      return sendError(res, 400, "Parameter ID koleksi tidak valid.");
    }

    const collection = await db.Collection.findByPk(id, {
      include: [
        {
          model: db.Bookmark,
          as: "bookmarks",
          include: [
            {
              model: db.Article,
              as: "article",
              include: [{ model: db.Source, as: "source", attributes: ["id", "name"] }]
            }
          ]
        }
      ]
    });

    if (!collection) {
      return sendError(res, 404, "Koleksi tidak ditemukan.");
    }

    if (collection.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin mengekspor koleksi ini.");
    }

    const format =
      typeof req.query.format === "string" ? req.query.format.trim().toLowerCase() : "md";

    if (format === "json") {
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="morningtech-collection-${collection.id}.json"`
      );
      return sendSuccess(res, 200, "Koleksi berhasil diekspor (JSON).", collection);
    }

    const markdown = exportCollectionToMarkdown(collection);
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="morningtech-collection-${collection.id}.md"`
    );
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
  getPublicBySlug,
  exportCollection
};
