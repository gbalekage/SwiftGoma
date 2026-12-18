import { RedisStore, type RedisReply } from "rate-limit-redis";
import { redis } from "./redis.ts";

export function createRateLimitStore(name: string): RedisStore {
  return new RedisStore({
    prefix: `rl:${name}:`,
    sendCommand: (command: string, ...args: string[]) => {
      if (redis.status === "end" || redis.status === "reconnecting") {
        return Promise.reject(new Error("Redis is not available"));
      }
      return redis.call(command, ...args) as Promise<RedisReply>;
    },
  });
}
