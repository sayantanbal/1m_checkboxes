const express = require("express");
const {
  GRID_COLUMNS,
  GRID_ROWS,
  TOTAL_CHECKBOXES,
} = require("../config/constants");
const { getCheckboxWindow, getStats } = require("../lib/checkboxStore");
const { consumeRateLimit } = require("../lib/rateLimiter");

const HTTP_RATE_LIMIT_WINDOW_MS = 1000;
const HTTP_RATE_LIMIT_MAX = 30;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function createApiRouter({ redis, env }) {
  const router = express.Router();

  router.use(async (request, response, next) => {
    const actor = request.session?.user?.id || request.ip;
    const limit = await consumeRateLimit(redis, {
      key: `rate:http:${actor}:${request.path}`,
      limit: HTTP_RATE_LIMIT_MAX,
      windowMs: HTTP_RATE_LIMIT_WINDOW_MS,
    });

    response.setHeader("X-RateLimit-Remaining", String(limit.remaining));

    if (!limit.allowed) {
      return response.status(429).json({
        error: "rate_limited",
        retryAfterMs: Math.max(0, limit.resetAt - Date.now()),
      });
    }

    next();
  });

  router.get("/config", (request, response) => {
    response.json({
      totalCheckboxes: TOTAL_CHECKBOXES,
      gridColumns: GRID_COLUMNS,
      gridRows: GRID_ROWS,
      cellSize: env.cellSize,
      authenticated: Boolean(request.session?.user),
      user: request.session?.user || null,
    });
  });

  router.get("/window", async (request, response, next) => {
    try {
      const rowStart = clamp(
        Number(request.query.rowStart || 0),
        0,
        GRID_ROWS - 1,
      );
      const rowEnd = clamp(
        Number(request.query.rowEnd || rowStart),
        rowStart,
        GRID_ROWS - 1,
      );
      const colStart = clamp(
        Number(request.query.colStart || 0),
        0,
        GRID_COLUMNS - 1,
      );
      const colEnd = clamp(
        Number(request.query.colEnd || colStart),
        colStart,
        GRID_COLUMNS - 1,
      );

      const cells = [];
      for (let row = rowStart; row <= rowEnd; row += 1) {
        const startIndex = row * GRID_COLUMNS + colStart;
        const endIndex = row * GRID_COLUMNS + colEnd;
        const values = await getCheckboxWindow(redis, { startIndex, endIndex });
        cells.push(values);
      }

      const { checkedCount } = await getStats(redis);

      response.json({
        rowStart,
        rowEnd,
        colStart,
        colEnd,
        checkedCount,
        totalCheckboxes: TOTAL_CHECKBOXES,
        cells,
      });
    } catch (error) {
      next(error);
    }
  });

  router.get("/me", (request, response) => {
    response.json({ user: request.session?.user || null });
  });

  return router;
}

module.exports = { createApiRouter };
