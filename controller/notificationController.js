const { Op } = require("sequelize");
const db = require("../models");
const { assertSafeExternalUrl } = require("../utils/urlGuard");
const { sendToChannel } = require("../services/notificationService");
const { sendSuccess, sendError, parsePositiveInt } = require("../utils/response");

const ALLOWED_CHANNEL_TYPES = ["discord", "slack", "telegram"];

async function create(req, res, next) {
  try {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    const channelType =
      typeof req.body.channel_type === "string"
        ? req.body.channel_type.trim().toLowerCase()
        : "";
    const webhookUrl =
      typeof req.body.webhook_url === "string" ? req.body.webhook_url.trim() : null;
    const telegramChatId =
      typeof req.body.telegram_chat_id === "string"
        ? req.body.telegram_chat_id.trim()
        : null;
    const isActive =
      typeof req.body.is_active === "boolean" ? req.body.is_active : true;

    if (!name || !ALLOWED_CHANNEL_TYPES.includes(channelType)) {
      return sendError(
        res,
        400,
        `Nama dan channel_type (${ALLOWED_CHANNEL_TYPES.join(", ")}) wajib diisi.`
      );
    }

    if (channelType === "telegram") {
      if (!telegramChatId) {
        return sendError(res, 400, "Field telegram_chat_id wajib diisi untuk channel Telegram.");
      }
    } else {
      if (!webhookUrl) {
        return sendError(res, 400, `Field webhook_url wajib diisi untuk channel ${channelType}.`);
      }
      try {
        await assertSafeExternalUrl(webhookUrl);
      } catch (err) {
        return sendError(res, err.statusCode || 400, err.message);
      }
    }

    const channel = await db.NotificationChannel.create({
      user_id: req.user.id,
      name: name.slice(0, 120),
      channel_type: channelType,
      webhook_url: channelType === "telegram" ? null : webhookUrl,
      telegram_chat_id: channelType === "telegram" ? telegramChatId : null,
      is_active: isActive
    });

    return sendSuccess(res, 201, "Channel notifikasi berhasil ditambahkan.", channel);
  } catch (err) {
    return next(err);
  }
}

async function getAll(req, res, next) {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const type =
      typeof req.query.channel_type === "string"
        ? req.query.channel_type.trim().toLowerCase()
        : "";

    const where = { user_id: req.user.id };
    if (q) {
      where.name = { [Op.iLike]: `%${q}%` };
    }
    if (type && ALLOWED_CHANNEL_TYPES.includes(type)) {
      where.channel_type = type;
    }

    const channels = await db.NotificationChannel.findAll({
      where,
      order: [["created_at", "DESC"]]
    });

    return sendSuccess(res, 200, "Daftar channel notifikasi berhasil diambil.", channels, {
      total: channels.length
    });
  } catch (err) {
    return next(err);
  }
}

async function getById(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, null);
    if (!id) {
      return sendError(res, 400, "Parameter ID channel notifikasi tidak valid.");
    }

    const channel = await db.NotificationChannel.findByPk(id);
    if (!channel) {
      return sendError(res, 404, "Channel notifikasi tidak ditemukan.");
    }

    if (channel.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin mengakses channel ini.");
    }

    return sendSuccess(res, 200, "Detail channel notifikasi berhasil diambil.", channel);
  } catch (err) {
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, null);
    if (!id) {
      return sendError(res, 400, "Parameter ID channel notifikasi tidak valid.");
    }

    const channel = await db.NotificationChannel.findByPk(id);
    if (!channel) {
      return sendError(res, 404, "Channel notifikasi tidak ditemukan.");
    }

    if (channel.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin mengubah channel ini.");
    }

    const updates = {};

    if (req.body.name !== undefined) {
      const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
      if (!name) return sendError(res, 400, "Nama channel tidak boleh kosong.");
      updates.name = name.slice(0, 120);
    }

    if (req.body.webhook_url !== undefined) {
      const url = typeof req.body.webhook_url === "string" ? req.body.webhook_url.trim() : "";
      if (url) {
        try {
          await assertSafeExternalUrl(url);
        } catch (err) {
          return sendError(res, err.statusCode || 400, err.message);
        }
        updates.webhook_url = url;
      } else {
        updates.webhook_url = null;
      }
    }

    if (req.body.telegram_chat_id !== undefined) {
      updates.telegram_chat_id =
        typeof req.body.telegram_chat_id === "string"
          ? req.body.telegram_chat_id.trim() || null
          : null;
    }

    if (req.body.is_active !== undefined) {
      if (typeof req.body.is_active !== "boolean") {
        return sendError(res, 400, "Field is_active harus berupa boolean.");
      }
      updates.is_active = req.body.is_active;
    }

    await channel.update(updates);
    return sendSuccess(res, 200, "Channel notifikasi berhasil diperbarui.", channel);
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, null);
    if (!id) {
      return sendError(res, 400, "Parameter ID channel notifikasi tidak valid.");
    }

    const channel = await db.NotificationChannel.findByPk(id);
    if (!channel) {
      return sendError(res, 404, "Channel notifikasi tidak ditemukan.");
    }

    if (channel.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin menghapus channel ini.");
    }

    await channel.destroy();
    return sendSuccess(res, 200, "Channel notifikasi berhasil dihapus.");
  } catch (err) {
    return next(err);
  }
}

async function testChannel(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, null);
    if (!id) {
      return sendError(res, 400, "Parameter ID channel notifikasi tidak valid.");
    }

    const channel = await db.NotificationChannel.findByPk(id);
    if (!channel) {
      return sendError(res, 404, "Channel notifikasi tidak ditemukan.");
    }

    if (channel.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin menguji channel ini.");
    }

    const result = await sendToChannel(
      channel,
      `MorningTech Test Ping — Channel "${channel.name}" terhubung dengan baik.`
    );
    await channel.update({ last_sent_at: new Date() });

    return sendSuccess(res, 200, "Pesan uji coba berhasil dikirim ke channel notifikasi.", result);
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
  testChannel
};
