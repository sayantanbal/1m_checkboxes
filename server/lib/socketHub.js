const { randomUUID } = require("crypto");
const WebSocket = require("ws");
const { applyCheckboxState } = require("./checkboxStore");
const { consumeRateLimit } = require("./rateLimiter");

const SOCKET_RATE_LIMIT_WINDOW_MS = 1000;
const SOCKET_RATE_LIMIT_MAX = 20;

function serializeUser(user) {
  if (!user) {
    return null;
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
  };
}

function createUpgradeResponse() {
  const headers = new Map();
  return {
    getHeader(name) {
      return headers.get(String(name).toLowerCase());
    },
    setHeader(name, value) {
      headers.set(String(name).toLowerCase(), value);
    },
    writeHead() {},
    end() {},
    on() {},
    once() {},
    emit() {},
  };
}

function createSocketHub({ redis, pubsub, env, sessionMiddleware }) {
  const sockets = new Map();
  const channelName = "checkbox:updates:v1";

  const server = new WebSocket.Server({ noServer: true });

  async function broadcast(message) {
    const payload = JSON.stringify(message);
    for (const socket of sockets.values()) {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(payload);
      }
    }
  }

  async function sendToSocket(socket, message) {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  }

  async function registerSocket(socket, user, requestMeta) {
    const socketId = randomUUID();
    const safeUser = serializeUser(user);

    sockets.set(socketId, socket);
    socket.meta = {
      socketId,
      user: safeUser,
      ip: requestMeta.ip,
    };

    await redis.hSet(`socket:${socketId}`, {
      socketId,
      userId: safeUser?.id || "anonymous",
      userName: safeUser?.name || "Anonymous",
      ip: requestMeta.ip,
      connectedAt: String(Date.now()),
    });
    await redis.sAdd("sockets:online:v1", socketId);
    if (safeUser?.id) {
      await redis.sAdd(`user:${safeUser.id}:sockets:v1`, socketId);
    }

    await sendToSocket(socket, {
      type: "session:ready",
      socketId,
      user: safeUser,
      readOnly: !safeUser,
    });

    socket.on("message", async (rawMessage) => {
      let parsed;
      try {
        parsed = JSON.parse(rawMessage.toString("utf8"));
      } catch (_error) {
        await sendToSocket(socket, {
          type: "error",
          message: "Invalid JSON payload.",
        });
        return;
      }

      if (parsed.type !== "checkbox:toggle") {
        await sendToSocket(socket, {
          type: "error",
          message: "Unsupported event type.",
        });
        return;
      }

      const limiterKey = safeUser?.id
        ? `rate:ws:user:${safeUser.id}:toggle`
        : `rate:ws:socket:${socketId}:toggle`;
      const limit = await consumeRateLimit(redis, {
        key: limiterKey,
        limit: SOCKET_RATE_LIMIT_MAX,
        windowMs: SOCKET_RATE_LIMIT_WINDOW_MS,
      });

      if (!limit.allowed) {
        await sendToSocket(socket, {
          type: "rate_limited",
          scope: "socket",
          retryAfterMs: Math.max(0, limit.resetAt - Date.now()),
        });
        return;
      }

      if (!safeUser) {
        await sendToSocket(socket, {
          type: "auth_required",
          message: "Login to change checkbox state.",
        });
        return;
      }

      const index = Number(parsed.index);
      const desired = Boolean(parsed.desired);

      if (
        !Number.isInteger(index) ||
        index < 0 ||
        index >= env.totalCheckboxes
      ) {
        await sendToSocket(socket, {
          type: "error",
          message: "Invalid checkbox index.",
        });
        return;
      }

      const applied = await applyCheckboxState(redis, { index, desired });
      if (!applied.changed) {
        await sendToSocket(socket, {
          type: "checkbox:ack",
          index,
          value: applied.current,
          checkedCount: applied.checkedCount,
        });
        return;
      }

      await pubsub.publish(
        channelName,
        JSON.stringify({
          type: "checkbox:update",
          index,
          value: applied.current,
          checkedCount: applied.checkedCount,
          actor: safeUser,
        }),
      );
    });

    socket.on("close", async () => {
      sockets.delete(socketId);
      await redis.del(`socket:${socketId}`);
      await redis.sRem("sockets:online:v1", socketId);
      if (safeUser?.id) {
        await redis.sRem(`user:${safeUser.id}:sockets:v1`, socketId);
      }
    });
  }

  void pubsub.subscribe(channelName, (message) => {
    const payload = JSON.parse(message);
    void broadcast(payload);
  });

  return {
    server,
    attachUpgrade(httpServer, getUpgradeContext) {
      httpServer.on("upgrade", (request, socket, head) => {
        if (!request.url?.startsWith("/ws")) {
          socket.destroy();
          return;
        }

        const response = createUpgradeResponse();
        sessionMiddleware(request, response, () => {
          const context = getUpgradeContext(request);
          server.handleUpgrade(request, socket, head, (ws) => {
            ws.upgradeUser = context.user;
            ws.upgradeReqMeta = { ip: context.ip };
            server.emit("connection", ws, request);
          });
        });
      });
    },
  };
}

module.exports = { createSocketHub };
