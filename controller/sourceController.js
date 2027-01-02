const { Op } = require("sequelize");
const db = require("../models");
const { sendSuccess, sendError, parsePositiveInt } = require("../utils/response");
const { assertSafeExternalUrl } = require("../utils/urlGuard");
const { fetchSimpleRssArticles } = require("../services/newsSyncService");

const ALLOWED_TYPES = ["devto", "hackernews", "rss", "custom"];

function isValidHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch (err) {
    return false;
  }
}

async function create(req, res, next) {
  try {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    const url = typeof req.body.url === "string" ? req.body.url.trim() : "";
    const type = typeof req.body.type === "string" ? req.body.type.trim().toLowerCase() : "rss";
    const isActive =
      typeof req.body.is_active === "boolean" ? req.body.is_active : true;

    if (!name || !url) {
      return sendError(res, 400, "Nama dan URL sumber berita wajib diisi.");
    }

    if (!isValidHttpUrl(url)) {
      return sendError(res, 400, "URL sumber harus menggunakan protokol http atau https.");
    }

    try {
      await assertSafeExternalUrl(url);
    } catch (err) {
      return sendError(res, err.statusCode || 400, err.message);
    }

    if (!ALLOWED_TYPES.includes(type)) {
      return sendError(
        res,
        400,
        `Tipe sumber tidak valid. Pilihan: ${ALLOWED_TYPES.join(", ")}.`
      );
    }

    const existing = await db.Source.findOne({ where: { url } });
    if (existing) {
      return sendError(res, 409, "URL sumber berita sudah terdaftar.");
    }

    const source = await db.Source.create({
      user_id: req.user.id,
      name,
      url,
      type,
      is_active: isActive
    });

    return sendSuccess(res, 201, "Sumber berita berhasil ditambahkan.", source);
  } catch (err) {
    return next(err);
  }
}

async function getAll(req, res, next) {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const type = typeof req.query.type === "string" ? req.query.type.trim().toLowerCase() : "";
    const isActiveParam = req.query.is_active;

    const where = {
      [Op.and]: [
        {
          [Op.or]: [{ user_id: null }, { user_id: req.user.id }]
        }
      ]
    };

    if (q) {
      where[Op.and].push({
        [Op.or]: [
          { name: { [Op.iLike]: `%${q}%` } },
          { url: { [Op.iLike]: `%${q}%` } }
        ]
      });
    }

    if (type && ALLOWED_TYPES.includes(type)) {
      where[Op.and].push({ type });
    }

    if (isActiveParam === "true" || isActiveParam === "false") {
      where[Op.and].push({ is_active: isActiveParam === "true" });
    }

    const sources = await db.Source.findAll({
      where,
      order: [
        ["user_id", "ASC"],
        ["id", "ASC"]
      ]
    });

    return sendSuccess(res, 200, "Daftar sumber berita berhasil diambil.", sources, {
      total: sources.length
    });
  } catch (err) {
    return next(err);
  }
}

async function getById(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, null);
    if (!id) {
      return sendError(res, 400, "Parameter ID sumber tidak valid.");
    }

    const source = await db.Source.findByPk(id, {
      include: [
        {
          model: db.Article,
          as: "articles",
          limit: 10,
          order: [["published_at", "DESC"]]
        }
      ]
    });

    if (!source) {
      return sendError(res, 404, "Sumber berita tidak ditemukan.");
    }

    if (source.user_id !== null && source.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin mengakses sumber berita ini.");
    }

    return sendSuccess(res, 200, "Detail sumber berita berhasil diambil.", source);
  } catch (err) {
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, null);
    if (!id) {
      return sendError(res, 400, "Parameter ID sumber tidak valid.");
    }

    const source = await db.Source.findByPk(id);
    if (!source) {
      return sendError(res, 404, "Sumber berita tidak ditemukan.");
    }

    if (source.user_id !== req.user.id) {
      return sendError(
        res,
        403,
        "Anda hanya dapat mengubah sumber berita kustom milik Anda sendiri."
      );
    }

    const updates = {};
    if (req.body.name !== undefined) {
      const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
      if (!name) return sendError(res, 400, "Nama sumber tidak boleh kosong.");
      updates.name = name;
    }

    if (req.body.url !== undefined) {
      const url = typeof req.body.url === "string" ? req.body.url.trim() : "";
      if (!isValidHttpUrl(url)) {
        return sendError(res, 400, "URL sumber tidak valid.");
      }
      try {
        await assertSafeExternalUrl(url);
      } catch (err) {
        return sendError(res, err.statusCode || 400, err.message);
      }
      updates.url = url;
    }

    if (req.body.type !== undefined) {
      const type = typeof req.body.type === "string" ? req.body.type.trim().toLowerCase() : "";
      if (!ALLOWED_TYPES.includes(type)) {
        return sendError(res, 400, "Tipe sumber tidak valid.");
      }
      updates.type = type;
    }

    if (req.body.is_active !== undefined) {
      if (typeof req.body.is_active !== "boolean") {
        return sendError(res, 400, "Field is_active harus berupa boolean.");
      }
      updates.is_active = req.body.is_active;
    }

    await source.update(updates);
    return sendSuccess(res, 200, "Sumber berita berhasil diperbarui.", source);
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, null);
    if (!id) {
      return sendError(res, 400, "Parameter ID sumber tidak valid.");
    }

    const source = await db.Source.findByPk(id);
    if (!source) {
      return sendError(res, 404, "Sumber berita tidak ditemukan.");
    }

    if (source.user_id !== req.user.id) {
      return sendError(
        res,
        403,
        "Anda hanya dapat menghapus sumber berita kustom milik Anda sendiri."
      );
    }

    await source.destroy();
    return sendSuccess(res, 200, "Sumber berita berhasil dihapus.");
  } catch (err) {
    return next(err);
  }
}

async function validateFeed(req, res, next) {
  try {
    const url = typeof req.body.url === "string" ? req.body.url.trim() : "";
    if (!url || !isValidHttpUrl(url)) {
      return sendError(res, 400, "URL feed RSS/Atom yang valid wajib diisi.");
    }

    try {
      await assertSafeExternalUrl(url);
    } catch (err) {
      return sendError(res, err.statusCode || 400, err.message);
    }

    let items;
    try {
      items = await fetchSimpleRssArticles(url, 3);
    } catch (err) {
      return sendError(res, 422, `Feed tidak dapat dibaca: ${err.message}`);
    }

    if (!Array.isArray(items) || items.length === 0) {
      return sendError(res, 422, "Feed tidak mengandung item artikel RSS/Atom yang valid.");
    }

    return sendSuccess(res, 200, "Feed RSS/Atom valid dan siap ditambahkan.", {
      valid: true,
      url,
      sampleCount: items.length,
      preview: items.map((item) => ({
        title: item.title,
        url: item.url,
        author: item.author,
        published_at: item.published_at,
        image_url: item.image_url
      }))
    });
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
  validateFeed
};
