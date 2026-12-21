import { userInfo } from "node:os";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { env } from "../config/env.ts";
import { enqueueEmail } from "../emails/enqueue.ts";
import { recordAdminAction } from "../features/admin/utils/audit.ts";
import { normalizeEmail } from "../features/auth/utils/identifiers.ts";
import {
  EMAIL_RULE,
  readString,
  type ValidationIssue,
} from "../features/auth/validations/common.ts";
import { Prisma } from "../generated/prisma/client.ts";
import { UserRole, UserStatus } from "../generated/prisma/enums.ts";
import { closeDatabase, prisma } from "../lib/prisma.ts";
import { closeRedis, connectRedis } from "../lib/redis.ts";
import { closeQueues } from "../queues/index.ts";

const USAGE =
  'Usage: node --env-file-if-exists=.env src/scripts/create-admin.ts --email <email> --name "<name>"';

const NAME_RULE = { required: true, min: 2, max: 80 };

function operatorName(): string {
  try {
    return userInfo().username;
  } catch {
    return "unknown";
  }
}

function isUniqueViolation(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002"
  );
}

let rawEmail: string | undefined;
let rawName: string | undefined;
try {
  const { values } = parseArgs({
    options: {
      email: { type: "string" },
      name: { type: "string" },
    },
    strict: true,
  });
  rawEmail = values.email;
  rawName = values.name;
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  console.error(USAGE);
  process.exit(1);
}

const issues: ValidationIssue[] = [];
const email = readString(
  { email: rawEmail === undefined ? undefined : normalizeEmail(rawEmail) },
  "email",
  issues,
  EMAIL_RULE,
);
const name = readString({ name: rawName }, "name", issues, NAME_RULE);

if (!email || !name || issues.length > 0) {
  for (const issue of issues) {
    console.error(`--${issue.field}: ${issue.message}`);
  }
  console.error(USAGE);
  process.exit(1);
}

const emailInUse = `An account already uses ${email}. Nothing was changed.`;
const operator = operatorName();
const rl = createInterface({ input: stdin, output: stdout });

try {
  await connectRedis();

  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });

  if (existing) {
    console.error(emailInUse);
    process.exitCode = 1;
  } else {
    console.log("");
    console.log(`Email: ${email}`);
    console.log(`Name:  ${name}`);
    console.log(`Role:  ${UserRole.admin}`);
    console.log("");

    const answer = await rl.question(
      `Type the email (${email}) to create this admin: `,
    );

    if (normalizeEmail(answer) !== email) {
      console.log("Cancelled: the email did not match. Nothing was changed.");
      process.exitCode = 1;
    } else {
      let userId: string | null = null;
      try {
        userId = await prisma.$transaction(async (tx) => {
          const user = await tx.user.create({
            data: {
              email,
              name,
              role: UserRole.admin,
              status: UserStatus.active,
              emailVerifiedAt: null,
              twoFactorEnabled: false,
            },
            select: { id: true },
          });
          await tx.authEvent.create({
            data: {
              type: "account.created",
              userId: user.id,
              metadata: { source: "script", operator },
            },
          });
          await recordAdminAction(
            {
              actorUserId: null,
              action: "admin.created",
              targetType: "user",
              targetId: user.id,
              metadata: { operator },
            },
            tx,
          );
          return user.id;
        });
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
        console.error(emailInUse);
        process.exitCode = 1;
      }

      if (userId) {
        const adminUrl = env.WEB_ADMIN_ORIGINS[0];
        if (adminUrl) {
          try {
            await enqueueEmail({
              template: "admin-welcome",
              to: email,
              data: { name, adminUrl },
            });
          } catch (err) {
            console.error("Welcome email could not be queued:", err);
          }
        } else {
          console.error("WEB_ADMIN_ORIGINS is empty: welcome email not sent.");
        }

        console.log("");
        console.log(`Done: admin ${email} created (id ${userId}).`);
      }
    }
  }
} catch (err) {
  console.error("Create admin failed:", err);
  process.exitCode = 1;
} finally {
  rl.close();
  await closeQueues();
  await closeRedis();
  await closeDatabase();
}
