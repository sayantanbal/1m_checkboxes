require("dotenv").config();

const {
  TOTAL_CHECKBOXES,
  GRID_COLUMNS,
  GRID_ROWS,
  CELL_SIZE,
} = require("./constants");

function toBool(value) {
  return String(value).toLowerCase() === "true";
}

function getEnv() {
  const port = Number(process.env.PORT || 3000);
  const baseUrl = process.env.BASE_URL || `http://localhost:${port}`;

  return {
    port,
    baseUrl,
    sessionSecret:
      process.env.SESSION_SECRET || "local-development-only-secret",
    redisUrl: process.env.REDIS_URL || "redis://localhost:6379",
    googleClientId: process.env.GOOGLE_CLIENT_ID || "",
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
    googleCallbackUrl:
      process.env.GOOGLE_CALLBACK_URL || `${baseUrl}/auth/google/callback`,
    enableDevLogin: toBool(process.env.ENABLE_DEV_LOGIN),
    devLoginName: process.env.DEV_LOGIN_NAME || "Local Demo User",
    devLoginEmail: process.env.DEV_LOGIN_EMAIL || "demo@example.com",
    devLoginAvatar:
      process.env.DEV_LOGIN_AVATAR ||
      "https://www.gravatar.com/avatar/?d=identicon",
    totalCheckboxes: TOTAL_CHECKBOXES,
    gridColumns: GRID_COLUMNS,
    gridRows: GRID_ROWS,
    cellSize: CELL_SIZE,
  };
}

module.exports = { getEnv };
