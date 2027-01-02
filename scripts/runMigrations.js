require("dotenv").config();

const fs = require("fs");
const path = require("path");
const db = require("../models");

const MIGRATIONS_DIR = path.join(__dirname, "..", "migrations");

async function runMigrations() {
  const queryInterface = db.sequelize.getQueryInterface();
  await db.sequelize.authenticate();

  await db.sequelize.query(`
    CREATE TABLE IF NOT EXISTS sequelize_migrations (
      name VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const [appliedRows] = await db.sequelize.query(
    "SELECT name FROM sequelize_migrations ORDER BY name ASC;"
  );
  const appliedSet = new Set(appliedRows.map((row) => row.name));

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith(".js"))
    .sort();

  let executed = 0;

  for (const file of files) {
    if (appliedSet.has(file)) {
      console.log(`[skip] ${file}`);
      continue;
    }

    const migration = require(path.join(MIGRATIONS_DIR, file));
    if (typeof migration.up !== "function") {
      throw new Error(`Migration ${file} tidak memiliki fungsi up().`);
    }

    console.log(`[apply] ${file}`);
    await migration.up(queryInterface, db.Sequelize);
    await db.sequelize.query("INSERT INTO sequelize_migrations (name) VALUES (:name);", {
      replacements: { name: file }
    });
    executed += 1;
  }

  console.log(`Migrations selesai. Total dijalankan: ${executed}.`);
}

if (require.main === module) {
  runMigrations()
    .then(() => db.sequelize.close())
    .catch(async (err) => {
      console.error("Migration gagal:", err.message);
      await db.sequelize.close().catch(() => {});
      process.exit(1);
    });
}

module.exports = runMigrations;
