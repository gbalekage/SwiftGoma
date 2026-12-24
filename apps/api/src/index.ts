import { app } from "./app.ts";
import { env, productionEnvWarnings } from "./config/env.ts";
import { logger } from "./lib/logger.ts";
import { closeMailer } from "./lib/mailer.ts";
import { checkDatabase, closeDatabase } from "./lib/prisma.ts";
import { closeRealtime, initRealtime } from "./lib/realtime.ts";
import { closeRedis, connectRedis, waitForRedis } from "./lib/redis.ts";
import { closeQueues, producerConnection } from "./queues/index.ts";

for (const warning of productionEnvWarnings()) logger.warn(warning);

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

try {
  await initRealtime(server);
} catch (err) {
  logger.fatal({ err }, "Could not start Socket.IO");
  process.exit(1);
}

function closeHttpServer(): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}

let shuttingDown = false;

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`${signal} received, shutting down`);
    void (async () => {
      if (!(await closeRealtime())) await closeHttpServer();
      await closeQueues();
      closeMailer();
      await Promise.all([closeRedis(), closeDatabase()]);
      process.exit(0);
    })();
  });
}
