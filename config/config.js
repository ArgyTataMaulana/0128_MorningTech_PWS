require("dotenv").config();

const sslConfig = {
  ssl: {
    require: true,
    rejectUnauthorized: false
  }
};

const development = process.env.POSTGRES_URL
  ? {
      use_env_variable: "POSTGRES_URL",
      dialect: "postgres",
      logging: false,
      dialectOptions: sslConfig
    }
  : {
      username: process.env.DB_USER || "postgres",
      password: process.env.DB_PASS || "postgres",
      database: process.env.DB_DATABASE || "morningtech_pws",
      host: process.env.DB_HOST || "127.0.0.1",
      port: Number(process.env.DB_PORT) || 5432,
      dialect: process.env.DB_DIALECT || "postgres",
      logging: false
    };

const production = {
  use_env_variable: "POSTGRES_URL",
  dialect: "postgres",
  logging: false,
  dialectOptions: sslConfig
};

module.exports = {
  development,
  production
};
