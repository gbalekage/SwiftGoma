import { Router } from "express";
import {
  loginEmailLimit,
  loginIpLimit,
  otpSendEmailLimit,
  otpSendIpLimit,
} from "../../../middlewares/auth-rate-limit.ts";
import {
  resendSignUpCodeHandler,
  signUpHandler,
  verifySignUpHandler,
} from "../controllers/sign-up.ts";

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
