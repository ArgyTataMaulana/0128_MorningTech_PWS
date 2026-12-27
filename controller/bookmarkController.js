const { Op } = require("sequelize");
const db = require("../models");
const { sendSuccess, sendError, parsePositiveInt } = require("../utils/response");

async function create(req, res, next) {
  try {
    const articleId = parsePositiveInt(req.body.article_id, null);
    const collectionId =
      req.body.collection_id !== undefined && req.body.collection_id !== null
        ? parsePositiveInt(req.body.collection_id, null)
        : null;
    const note = typeof req.body.note === "string" ? req.body.note.trim() : null;

    if (!articleId) {
      return sendError(res, 400, "Field article_id wajib diisi dengan angka valid.");
    }

    const article = await db.Article.findByPk(articleId);
    if (!article) {
      return sendError(res, 404, "Artikel tidak ditemukan.");
    }

    if (collectionId) {
      const collection = await db.Collection.findByPk(collectionId);
      if (!collection) {
        return sendError(res, 404, "Koleksi tidak ditemukan.");
      }
      if (collection.user_id !== req.user.id) {
        return sendError(res, 403, "Anda tidak memiliki izin menggunakan koleksi ini.");
      }
    }

    const existing = await db.Bookmark.findOne({
      where: { user_id: req.user.id, article_id: articleId }
    });
    if (existing) {
      return sendError(res, 409, "Artikel ini sudah tersimpan di daftar bookmark Anda.");
    }

    const bookmark = await db.Bookmark.create({
      user_id: req.user.id,
      article_id: articleId,
      collection_id: collectionId,
      note,
      is_read: false
    });

    const fullBookmark = await db.Bookmark.findByPk(bookmark.id, {
      include: [
        {
          model: db.Article,
          as: "article",
          include: [{ model: db.Source, as: "source", attributes: ["id", "name"] }]
        },
        { model: db.Collection, as: "collection", attributes: ["id", "name"] }
      ]
    });

    return sendSuccess(res, 201, "Artikel berhasil disimpan ke bookmark.", fullBookmark);
  } catch (err) {
    return next(err);
  }
}

async function getAll(req, res, next) {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const collectionId = parsePositiveInt(req.query.collection_id, null);
    const isReadParam = req.query.is_read;

    const where = { user_id: req.user.id };
    if (collectionId) {
      where.collection_id = collectionId;
    }
    if (isReadParam === "true" || isReadParam === "false") {
      where.is_read = isReadParam === "true";
    }

    if (q) {
      where[Op.or] = [
        { note: { [Op.iLike]: `%${q}%` } },
        { "$article.title$": { [Op.iLike]: `%${q}%` } },
        { "$article.summary$": { [Op.iLike]: `%${q}%` } }
      ];
    }

    const bookmarks = await db.Bookmark.findAll({
      where,
      include: [
        {
          model: db.Article,
          as: "article",
          required: true,
          include: [{ model: db.Source, as: "source", attributes: ["id", "name"] }]
        },
        {
          model: db.Collection,
          as: "collection",
          attributes: ["id", "name"]
        }
      ],
      order: [["created_at", "DESC"]]
    });

    return sendSuccess(res, 200, "Daftar bookmark berhasil diambil.", bookmarks, {
      total: bookmarks.length
    });
  } catch (err) {
    return next(err);
  }
}

async function getById(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, null);
    if (!id) {
      return sendError(res, 400, "Parameter ID bookmark tidak valid.");
    }

    const bookmark = await db.Bookmark.findByPk(id, {
      include: [
        {
          model: db.Article,
          as: "article",
          include: [{ model: db.Source, as: "source", attributes: ["id", "name"] }]
        },
        { model: db.Collection, as: "collection", attributes: ["id", "name"] }
      ]
    });

    if (!bookmark) {
      return sendError(res, 404, "Bookmark tidak ditemukan.");
    }

    if (bookmark.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin mengakses bookmark ini.");
    }

    return sendSuccess(res, 200, "Detail bookmark berhasil diambil.", bookmark);
  } catch (err) {
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, null);
    if (!id) {
      return sendError(res, 400, "Parameter ID bookmark tidak valid.");
    }

    const bookmark = await db.Bookmark.findByPk(id);
    if (!bookmark) {
      return sendError(res, 404, "Bookmark tidak ditemukan.");
    }

    if (bookmark.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin mengubah bookmark ini.");
    }

    const updates = {};

    if (req.body.note !== undefined) {
      updates.note = typeof req.body.note === "string" ? req.body.note.trim() : null;
    }

    if (req.body.is_read !== undefined) {
      if (typeof req.body.is_read !== "boolean") {
        return sendError(res, 400, "Field is_read harus berupa boolean.");
      }
      updates.is_read = req.body.is_read;
    }

    if (req.body.collection_id !== undefined) {
      if (req.body.collection_id === null || req.body.collection_id === "") {
        updates.collection_id = null;
      } else {
        const collectionId = parsePositiveInt(req.body.collection_id, null);
        if (!collectionId) {
          return sendError(res, 400, "Field collection_id tidak valid.");
        }
        const collection = await db.Collection.findByPk(collectionId);
        if (!collection) {
          return sendError(res, 404, "Koleksi tidak ditemukan.");
        }
        if (collection.user_id !== req.user.id) {
          return sendError(res, 403, "Anda tidak memiliki izin menggunakan koleksi ini.");
        }
        updates.collection_id = collectionId;
      }
    }

    await bookmark.update(updates);

    const updated = await db.Bookmark.findByPk(id, {
      include: [
        {
          model: db.Article,
          as: "article",
          include: [{ model: db.Source, as: "source", attributes: ["id", "name"] }]
        },
        { model: db.Collection, as: "collection", attributes: ["id", "name"] }
      ]
    });

    return sendSuccess(res, 200, "Bookmark berhasil diperbarui.", updated);
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, null);
    if (!id) {
      return sendError(res, 400, "Parameter ID bookmark tidak valid.");
    }

    const bookmark = await db.Bookmark.findByPk(id);
    if (!bookmark) {
      return sendError(res, 404, "Bookmark tidak ditemukan.");
    }

    if (bookmark.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin menghapus bookmark ini.");
    }

    await bookmark.destroy();
    return sendSuccess(res, 200, "Bookmark berhasil dihapus.");
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  create,
  getAll,
  getById,
  update,
  remove
};
