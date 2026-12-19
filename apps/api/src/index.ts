import { app } from "./app.ts";
import { env } from "./config/env.ts";
import { logger } from "./lib/logger.ts";
import { closeMailer } from "./lib/mailer.ts";
import { checkDatabase, closeDatabase } from "./lib/prisma.ts";
import { closeRedis, connectRedis, waitForRedis } from "./lib/redis.ts";
import { closeQueues, producerConnection } from "./queues/index.ts";

try {
  await Promise.all([
    connectRedis(),
    waitForRedis(producerConnection),
    checkDatabase(),
  ]);
} catch (err) {
  logger.fatal({ err }, "Could not connect to Redis or the database");
  process.exit(1);
}

const server = app.listen(env.PORT, () => {
  logger.info(
    `API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`,
  );
});

server.on("error", (err) => {
  logger.fatal({ err }, "Server failed to start");
  process.exit(1);
});

let shuttingDown = false;

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`${signal} received, shutting down`);
    server.close(async () => {
      await closeQueues();
      closeMailer();
      await Promise.all([closeRedis(), closeDatabase()]);
      process.exit(0);
    });
  });
}
