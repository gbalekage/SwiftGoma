import { userInfo } from "node:os";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { resetTwoFactor } from "../features/admin/services/users.ts";
import { normalizeEmail } from "../features/auth/utils/identifiers.ts";
import { closeDatabase, prisma } from "../lib/prisma.ts";
import { closeRedis, connectRedis } from "../lib/redis.ts";
import { closeQueues } from "../queues/index.ts";

const USAGE =
  "Usage: node --env-file-if-exists=.env src/scripts/reset-two-factor.ts --email <email>";

function operatorName(): string {
  try {
    return userInfo().username;
  } catch {
    return "unknown";
  }
}

let rawEmail: string | undefined;
try {
  const { values } = parseArgs({
    options: { email: { type: "string" } },
    strict: true,
  });
  rawEmail = values.email;
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  console.error(USAGE);
  process.exit(1);
}

if (!rawEmail || rawEmail.trim() === "") {
  console.error(USAGE);
  process.exit(1);
}

const email = normalizeEmail(rawEmail);
const rl = createInterface({ input: stdin, output: stdout });

try {
  await connectRedis();

  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      status: true,
      twoFactorEnabled: true,
      twoFactorMethod: true,
    },
  });

  if (!user) {
    console.error(`No account found for ${email}.`);
    process.exitCode = 1;
  } else {
    const [hasSecret, recoveryCodes, activeSessions] = await Promise.all([
      prisma.totpSecret.count({ where: { userId: user.id } }),
      prisma.recoveryCode.count({ where: { userId: user.id, usedAt: null } }),
      prisma.session.count({
        where: {
          userId: user.id,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
      }),
    ]);

    console.log("");
    console.log(`Account:         ${user.email}`);
    console.log(`Name:            ${user.name ?? "-"}`);
    console.log(`Role / status:   ${user.role} / ${user.status}`);
    console.log(
      `Two-factor:      ${user.twoFactorEnabled ? `on (${user.twoFactorMethod})` : "off"}`,
    );
    console.log(`TOTP secret:     ${hasSecret > 0 ? "yes" : "no"}`);
    console.log(`Recovery codes:  ${recoveryCodes} unused`);
    console.log(`Active sessions: ${activeSessions}`);
    console.log("");

    if (!user.twoFactorEnabled && hasSecret === 0 && recoveryCodes === 0) {
      console.log("Two-factor authentication is not set up: nothing to reset.");
    } else {
      console.log(
        "This deletes the TOTP secret and all recovery codes, turns two-factor\n" +
          "authentication off and signs the account out everywhere.",
      );
      const answer = await rl.question(
        `Type the account email (${user.email}) to confirm: `,
      );

      if (normalizeEmail(answer) !== user.email) {
        console.log("Cancelled: the email did not match. Nothing was changed.");
        process.exitCode = 1;
      } else {
        const { revokedSessions } = await resetTwoFactor(user.id, {
          actorId: null,
          reason: null,
          operator: operatorName(),
        });

        console.log("");
        console.log(
          `Done: two-factor authentication reset for ${user.email}, ${revokedSessions} session(s) revoked.`,
        );
      }
    }
  }
} catch (err) {
  console.error("Reset failed:", err);
  process.exitCode = 1;
} finally {
  rl.close();
  await closeQueues();
  await closeRedis();
  await closeDatabase();
}
