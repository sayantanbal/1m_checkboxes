const path = require("path");
const express = require("express");
const session = require("express-session");
const RedisStore = require("connect-redis").default;
const helmet = require("helmet");
const morgan = require("morgan");
const passport = require("passport");
const { createRedisClients } = require("./lib/redis");
const { createApiRouter } = require("./routes/api");
const { createAuthRouter, configurePassport } = require("./routes/auth");
const { optionalUser } = require("./middleware/auth");
const { createSocketHub } = require("./lib/socketHub");

async function createApp(env) {
  const app = express();
  const { commandClient, pubsubClient, sessionClient } =
    await createRedisClients(env.redisUrl);

  const { credentialsReady } = configurePassport(env);

  const sessionMiddleware = session({
    store: new RedisStore({ client: sessionClient, prefix: "sess:" }),
    secret: env.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: false,
    },
  });

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(morgan("dev"));
  app.use(express.json({ limit: "64kb" }));
  app.use(express.urlencoded({ extended: false }));
  app.use(sessionMiddleware);
  app.use(passport.initialize());
  app.use(passport.session());
  app.use(optionalUser);

  app.use("/auth", createAuthRouter(env, credentialsReady));
  app.use("/api", createApiRouter({ redis: commandClient, env }));
  app.use(express.static(path.join(__dirname, "..", "client")));

  app.get("/", (_request, response) => {
    response.sendFile(path.join(__dirname, "..", "client", "index.html"));
  });

  app.use((error, _request, response, _next) => {
    console.error(error);
    response.status(500).json({
      error: "internal_server_error",
      message: error.message,
    });
  });

  const socketHub = createSocketHub({
    redis: commandClient,
    pubsub: pubsubClient,
    env,
    sessionMiddleware,
  });

  return {
    app,
    sessionMiddleware,
    socketHub,
    commandClient,
    pubsubClient,
    sessionClient,
  };
}

module.exports = { createApp };
