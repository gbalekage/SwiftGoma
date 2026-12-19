import { enqueueEmail } from "../emails/enqueue.ts";
import { logger } from "../lib/logger.ts";
import { waitForRedis } from "../lib/redis.ts";
import { closeQueues, producerConnection } from "../queues/index.ts";

const to = process.argv[2];
const name = process.argv[3] ?? "Utilisateur test";
if (!to) {
  console.error(
    'Usage: node --env-file-if-exists=.env src/scripts/send-test-email.ts <email> ["Name"]',
  );
  process.exit(1);
}

await waitForRedis(producerConnection);
await enqueueEmail({
  template: "new-sign-in",
  to,
  data: { name, device: "Windows", activityUrl: "https://swiftgoma.com" },
});
logger.info("Test email queued");
await closeQueues();
