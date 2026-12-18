import { app } from "./app.ts";
import { env } from "./config/env.ts";

const server = app.listen(env.PORT, () => {
  console.log(
    `API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`,
  );
});

server.on("error", (err) => {
  console.error("Server failed to start:", err);
  process.exit(1);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
