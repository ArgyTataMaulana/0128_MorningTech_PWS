"use strict";

module.exports = (sequelize, DataTypes) => {
  const Collection = sequelize.define(
    "Collection",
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
      name: {
        type: DataTypes.STRING(120),
        allowNull: false
      },
      description: {
        type: DataTypes.TEXT,
        allowNull: true
      },
      is_public: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
      },
      share_slug: {
        type: DataTypes.STRING(80),
        allowNull: true,
        unique: true
      }
    },
    {
      tableName: "collections",
      underscored: true
    }
  );

  Collection.associate = (models) => {
    Collection.belongsTo(models.User, {
      foreignKey: "user_id",
      as: "user",
      onDelete: "CASCADE"
    });
    Collection.hasMany(models.Bookmark, {
      foreignKey: "collection_id",
      as: "bookmarks",
      onDelete: "SET NULL"
    });
    Collection.belongsToMany(models.Article, {
      through: models.Bookmark,
      foreignKey: "collection_id",
      otherKey: "article_id",
      as: "articles"
    });
  };

  return Collection;
};
