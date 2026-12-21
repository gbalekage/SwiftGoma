import { AppError } from "../../../errors/app-error.ts";
import { UserStatus, type UserRole } from "../../../generated/prisma/enums.ts";
import { CLIENT_ALLOWED_ROLES } from "../config/auth-policy.ts";
import type { AuthRequestContext } from "./request-context.ts";

export function canUseApp(
  user: { status: UserStatus; role: UserRole },
  ctx: AuthRequestContext,
): boolean {
  return (
    user.status === UserStatus.active &&
    CLIENT_ALLOWED_ROLES[ctx.client].has(user.role)
  );
}

export function invalidOtp(reason: string, attemptsLeft: number): AppError {
  return new AppError(400, "INVALID_OTP", "Invalid or expired code", {
    details: { reason, attemptsLeft },
  });
}
