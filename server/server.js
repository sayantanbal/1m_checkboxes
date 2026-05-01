const http = require("http");
const { createApp } = require("./app");
const { getEnv } = require("./config/env");

async function main() {
  const env = getEnv();
  const { app, socketHub } = await createApp(env);
  const httpServer = http.createServer(app);

  socketHub.attachUpgrade(httpServer, (request) => ({
    ip:
      request.socket.remoteAddress ||
      request.headers["x-forwarded-for"] ||
      "unknown",
    user: request.session?.user || null,
  }));

  httpServer.listen(env.port, () => {
    console.log(`1M Checkboxes server listening on ${env.baseUrl}`);
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
