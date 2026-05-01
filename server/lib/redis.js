const { createClient } = require("redis");

async function createRedisClients(redisUrl) {
  const commandClient = createClient({ url: redisUrl });
  const pubsubClient = createClient({ url: redisUrl });
  const sessionClient = createClient({ url: redisUrl });

  commandClient.on("error", (error) => {
    console.error("[redis:command]", error);
  });
  pubsubClient.on("error", (error) => {
    console.error("[redis:pubsub]", error);
  });
  sessionClient.on("error", (error) => {
    console.error("[redis:session]", error);
  });

  await Promise.all([
    commandClient.connect(),
    pubsubClient.connect(),
    sessionClient.connect(),
  ]);

  return { commandClient, pubsubClient, sessionClient };
}

module.exports = { createRedisClients };
