import type { Request, Response } from "express";
import { OAuthProvider } from "../../../generated/prisma/enums.ts";
import { getAuth } from "../middlewares/require-auth.ts";
import {
  assertProviderAllowed,
  linkProvider,
  listLinkedAccounts,
  signInWithOAuth,
  unlinkProvider,
} from "../services/oauth.ts";
import { oauthNonceInvalid } from "../utils/oauth-errors.ts";
import { consumeOAuthNonce, issueOAuthNonce } from "../utils/oauth-nonce.ts";
import {
  verifyAppleIdentityToken,
  verifyGoogleIdToken,
  type OAuthProfile,
} from "../utils/oauth-tokens.ts";
import {
  getAuthRequestContext,
  getRequestMeta,
} from "../utils/request-context.ts";
import {
  parseOAuthLink,
  parseOAuthProvider,
  parseOAuthSignIn,
} from "../validations/oauth.ts";
import { sendSignInResult, signInDevice } from "./sign-in.ts";

function noStore(res: Response): void {
  res.setHeader("Cache-Control", "no-store");
}

async function verifyProviderToken(
  provider: OAuthProvider,
  token: string,
  nonce: string,
): Promise<OAuthProfile> {
  if (!(await consumeOAuthNonce(nonce))) throw oauthNonceInvalid();
  return provider === OAuthProvider.google
    ? verifyGoogleIdToken(token, nonce)
    : verifyAppleIdentityToken(token, nonce);
}

export async function oauthNonceHandler(
  _req: Request,
  res: Response,
): Promise<void> {
  const result = await issueOAuthNonce();
  noStore(res);
  res.status(200).json(result);
}

async function handleSignIn(
  provider: OAuthProvider,
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const ctx = getAuthRequestContext(req);
  assertProviderAllowed(provider, ctx.client);
  const body = parseOAuthSignIn(req.body, provider, ctx.client);
  const profile = await verifyProviderToken(provider, body.token, body.nonce);
  const { result, isNewUser } = await signInWithOAuth({
    provider,
    profile,
    appleAuthorizationCode: body.authorizationCode,
    appleName: body.name,
    device: signInDevice(req, ctx.client, body.device),
    ctx,
  });
  sendSignInResult(res, ctx, result, { isNewUser });
}

export async function googleSignInHandler(
  req: Request,
  res: Response,
): Promise<void> {
  await handleSignIn(OAuthProvider.google, req, res);
}

export async function appleSignInHandler(
  req: Request,
  res: Response,
): Promise<void> {
  await handleSignIn(OAuthProvider.apple, req, res);
}

export async function listLinkedAccountsHandler(
  _req: Request,
  res: Response,
): Promise<void> {
  const auth = getAuth(res);
  const accounts = await listLinkedAccounts(auth.userId);
  noStore(res);
  res.status(200).json({ accounts });
}

export async function linkProviderHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  const provider = parseOAuthProvider(req.params.provider);
  assertProviderAllowed(provider, auth.client);
  const body = parseOAuthLink(req.body, provider);
  const profile = await verifyProviderToken(provider, body.token, body.nonce);
  const account = await linkProvider(
    auth,
    provider,
    profile,
    getRequestMeta(req),
    body.authorizationCode,
  );
  res.status(201).json({ account });
}

export async function unlinkProviderHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  const provider = parseOAuthProvider(req.params.provider);
  await unlinkProvider(auth, provider, getRequestMeta(req));
  res.status(204).end();
}
