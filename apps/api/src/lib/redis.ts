import { Redis, type RedisOptions } from "ioredis";
import { env } from "../config/env.ts";
import { logger } from "./logger.ts";

export function createRedisConnection(
  name: string,
  options: RedisOptions = {},
): Redis {
  const client = new Redis(env.REDIS_URL, {
    connectionName: `swiftgoma-${name}`,
    ...options,
  });

  let lastErrorMessage: string | undefined;

  client.on("error", (err: Error) => {
    if (err.message === lastErrorMessage) return;
    lastErrorMessage = err.message;
    logger.error({ err, redis: name }, "Redis error");
  });

  client.on("ready", () => {
    lastErrorMessage = undefined;
    logger.info({ redis: name }, "Redis ready");
  });

  client.on("reconnecting", () => {
    logger.debug({ redis: name }, "Redis reconnecting");
  });

  client.on("end", () => {
    logger.info({ redis: name }, "Redis connection closed");
  });

  return client;
}

export function waitForRedis(client: Redis): Promise<void> {
  if (client.status === "ready") return Promise.resolve();
  if (client.status === "end") {
    return Promise.reject(new Error("Redis connection was closed"));
  }

  if (client.status === "wait") return client.connect();

  return new Promise((resolve, reject) => {
    const onReady = () => {
      client.off("error", onError);
      resolve();
    };
    const onError = (err: Error) => {
      client.off("ready", onReady);
      reject(err);
    };
    client.once("ready", onReady);
    client.once("error", onError);
  });
}

export async function closeRedisConnection(client: Redis): Promise<void> {
  if (client.status === "end") return;
  if (client.status === "wait") {
    client.disconnect();
    return;
  }
  try {
    await client.quit();
  } catch {
    client.disconnect();
  }
}

export const redis = createRedisConnection("api", { lazyConnect: true });

export const connectRedis = (): Promise<void> => waitForRedis(redis);
export const closeRedis = (): Promise<void> => closeRedisConnection(redis);
