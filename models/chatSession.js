"use strict";

module.exports = (sequelize, DataTypes) => {
  const ChatSession = sequelize.define(
    "ChatSession",
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
      },
      user_id: {
        type: DataTypes.INTEGER,
        allowNull: false
      },
      title: {
        type: DataTypes.STRING(160),
        allowNull: false,
        defaultValue: "Briefing Pagi"
      }
    },
    {
      tableName: "chat_sessions",
      underscored: true
    }
  );

  ChatSession.associate = (models) => {
    ChatSession.belongsTo(models.User, {
      foreignKey: "user_id",
      as: "user",
      onDelete: "CASCADE"
    });
    ChatSession.hasMany(models.ChatMessage, {
      foreignKey: "session_id",
      as: "messages",
      onDelete: "CASCADE"
    });
  };

  return ChatSession;
};
