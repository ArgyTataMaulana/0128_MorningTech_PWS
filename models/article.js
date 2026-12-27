"use strict";

module.exports = (sequelize, DataTypes) => {
  const Article = sequelize.define(
    "Article",
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
      },
      source_id: {
        type: DataTypes.INTEGER,
        allowNull: false
      },
      title: {
        type: DataTypes.STRING(350),
        allowNull: false
      },
      summary: {
        type: DataTypes.TEXT,
        allowNull: true
      },
      url: {
        type: DataTypes.TEXT,
        allowNull: false,
        unique: true
      },
      author: {
        type: DataTypes.STRING(160),
        allowNull: true
      },
      image_url: {
        type: DataTypes.TEXT,
        allowNull: true
      },
      tags: {
        type: DataTypes.JSONB,
        allowNull: false,
        defaultValue: []
      },
      published_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW
      }
    },
    {
      tableName: "articles",
      underscored: true
    }
  );

  Article.associate = (models) => {
    Article.belongsTo(models.Source, {
      foreignKey: "source_id",
      as: "source",
      onDelete: "CASCADE"
    });
    Article.hasMany(models.Bookmark, {
      foreignKey: "article_id",
      as: "bookmarks",
      onDelete: "CASCADE"
    });
    Article.hasMany(models.Analysis, {
      foreignKey: "article_id",
      as: "analyses",
      onDelete: "CASCADE"
    });
    Article.belongsToMany(models.User, {
      through: models.Bookmark,
      foreignKey: "article_id",
      otherKey: "user_id",
      as: "bookmarkedByUsers"
    });
    Article.belongsToMany(models.Collection, {
      through: models.Bookmark,
      foreignKey: "article_id",
      otherKey: "collection_id",
      as: "collections"
    });
  };

  return Article;
};
