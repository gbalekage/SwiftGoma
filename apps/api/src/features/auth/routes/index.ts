import { Router } from "express";
import {
  loginEmailLimit,
  loginIpLimit,
  otpSendEmailLimit,
  otpSendIpLimit,
} from "../../../middlewares/auth-rate-limit.ts";
import { getSessionHandler, signOutHandler } from "../controllers/session.ts";
import {
  requestEmailSignInHandler,
  verifyEmailSignInHandler,
} from "../controllers/sign-in.ts";
import {
  resendSignUpCodeHandler,
  signUpHandler,
  verifySignUpHandler,
} from "../controllers/sign-up.ts";
import { requireAuth } from "../middlewares/require-auth.ts";

export const authRouter: Router = Router();

authRouter.post("/sign-up", otpSendIpLimit, otpSendEmailLimit, signUpHandler);
authRouter.post(
  "/sign-up/resend",
  otpSendIpLimit,
  otpSendEmailLimit,
  resendSignUpCodeHandler,
);
authRouter.post(
  "/sign-up/verify",
  loginIpLimit,
  loginEmailLimit,
  verifySignUpHandler,
);

authRouter.post(
  "/sign-in/email-otp",
  otpSendIpLimit,
  otpSendEmailLimit,
  requestEmailSignInHandler,
);
authRouter.post(
  "/sign-in/email-otp/verify",
  loginIpLimit,
  loginEmailLimit,
  verifyEmailSignInHandler,
);

authRouter.get(
  "/session",
  requireAuth({ allowPendingTwoFactor: true }),
  getSessionHandler,
);
authRouter.post(
  "/sign-out",
  requireAuth({ allowPendingTwoFactor: true }),
  signOutHandler,
);
