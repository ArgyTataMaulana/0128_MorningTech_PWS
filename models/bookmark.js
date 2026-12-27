"use strict";

module.exports = (sequelize, DataTypes) => {
  const Bookmark = sequelize.define(
    "Bookmark",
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
      article_id: {
        type: DataTypes.INTEGER,
        allowNull: false
      },
      collection_id: {
        type: DataTypes.INTEGER,
        allowNull: true
      },
      note: {
        type: DataTypes.TEXT,
        allowNull: true
      },
      is_read: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
      }
    },
    {
      tableName: "bookmarks",
      underscored: true,
      indexes: [
        {
          unique: true,
          fields: ["user_id", "article_id"]
        }
      ]
    }
  );

  Bookmark.associate = (models) => {
    Bookmark.belongsTo(models.User, {
      foreignKey: "user_id",
      as: "user",
      onDelete: "CASCADE"
    });
    Bookmark.belongsTo(models.Article, {
      foreignKey: "article_id",
      as: "article",
      onDelete: "CASCADE"
    });
    Bookmark.belongsTo(models.Collection, {
      foreignKey: "collection_id",
      as: "collection",
      onDelete: "SET NULL"
    });
  };

  return Bookmark;
};
