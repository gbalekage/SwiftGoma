import { closeQueues, getQueue, SYSTEM_JOBS } from "../queues/index.ts";

await getQueue("system").add(SYSTEM_JOBS.accountPurge, {});
console.log("account-purge job queued: check the worker logs.");
await closeQueues();
