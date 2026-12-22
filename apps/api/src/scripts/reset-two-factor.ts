import { userInfo } from "node:os";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { recordAdminAction } from "../features/admin/utils/audit.ts";
import { authRedisKeys } from "../features/auth/config/redis-keys.ts";
import { recordAuthEvent } from "../features/auth/utils/auth-events.ts";
import { normalizeEmail } from "../features/auth/utils/identifiers.ts";
import { revokeUserSessions } from "../features/auth/utils/session.ts";
import { closeDatabase, prisma } from "../lib/prisma.ts";
import { closeRedis, connectRedis, redis } from "../lib/redis.ts";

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
        await prisma.$transaction(async (tx) => {
          await tx.totpSecret.deleteMany({ where: { userId: user.id } });
          await tx.recoveryCode.deleteMany({ where: { userId: user.id } });
          await tx.user.update({
            where: { id: user.id },
            data: { twoFactorEnabled: false, twoFactorMethod: null },
          });
          await recordAdminAction(
            {
              actorUserId: null,
              action: "two_factor.reset_by_operator",
              targetType: "user",
              targetId: user.id,
              metadata: {
                operator: operatorName(),
                previousMethod: user.twoFactorMethod ?? "none",
              },
            },
            tx,
          );
        });

        const revokedSessions = await revokeUserSessions(
          user.id,
          "two_factor_reset",
        );

        await redis.del(
          authRedisKeys.twoFactorLock(user.id),
          authRedisKeys.twoFactorFailures(user.id),
        );

        await recordAuthEvent({
          type: "two_factor.reset",
          userId: user.id,
          metadata: {
            source: "script",
            operator: operatorName(),
            revokedSessions,
            previousMethod: user.twoFactorMethod ?? "none",
          },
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
  await closeRedis();
  await closeDatabase();
}
