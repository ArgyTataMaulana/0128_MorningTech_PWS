const { Op } = require("sequelize");
const db = require("../models");
const { sendSuccess, sendError, parsePositiveInt } = require("../utils/response");

async function create(req, res, next) {
  try {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    const description =
      typeof req.body.description === "string" ? req.body.description.trim() : null;

    if (!name) {
      return sendError(res, 400, "Nama koleksi wajib diisi.");
    }

    const collection = await db.Collection.create({
      user_id: req.user.id,
      name,
      description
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

module.exports = {
  create,
  getAll,
  getById,
  update,
  remove
};
