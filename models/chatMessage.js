"use strict";

module.exports = (sequelize, DataTypes) => {
  const ChatMessage = sequelize.define(
    "ChatMessage",
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
      },
      session_id: {
        type: DataTypes.INTEGER,
        allowNull: false
      },
      sender: {
        type: DataTypes.ENUM("user", "assistant"),
        allowNull: false
      },
      content: {
        type: DataTypes.TEXT,
        allowNull: false
      },
      referenced_article_ids: {
        type: DataTypes.JSONB,
        allowNull: false,
        defaultValue: []
      }
    },
    {
      tableName: "chat_messages",
      underscored: true
    }
  );

  ChatMessage.associate = (models) => {
    ChatMessage.belongsTo(models.ChatSession, {
      foreignKey: "session_id",
      as: "session",
      onDelete: "CASCADE"
    });
  };

  return ChatMessage;
};
