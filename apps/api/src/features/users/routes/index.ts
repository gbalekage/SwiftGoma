import { Router } from "express";
import { UserRole } from "../../../generated/prisma/enums.ts";
import {
  avatarUploadLimit,
  profileWriteLimit,
} from "../../../middlewares/auth-rate-limit.ts";
import { requireAuth } from "../../auth/middlewares/require-auth.ts";
import {
  createAddressHandler,
  deleteAddressHandler,
  listAddressesHandler,
  setDefaultAddressHandler,
  updateAddressHandler,
} from "../controllers/addresses.ts";
import {
  removeAvatarHandler,
  replaceAvatarHandler,
} from "../controllers/avatar.ts";
import {
  getNotificationPreferencesHandler,
  updateNotificationPreferencesHandler,
} from "../controllers/notification-preferences.ts";
import {
  getProfileHandler,
  updateProfileHandler,
} from "../controllers/profile.ts";
import { avatarBodyError, readAvatarBody } from "../middlewares/avatar-body.ts";
import { requireRole } from "../middlewares/require-role.ts";
import {
  addressesBuyersOnly,
  notificationsNotAvailable,
} from "../utils/user-errors.ts";

export const usersRouter: Router = Router();

const notificationRoles = requireRole(
  [UserRole.buyer, UserRole.rider, UserRole.seller],
  notificationsNotAvailable,
);
const buyersOnly = requireRole([UserRole.buyer], addressesBuyersOnly);

usersRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

usersRouter.get(
  "/me",
  requireAuth({ allowPendingDeletion: true }),
  getProfileHandler,
);
usersRouter.patch(
  "/me",
  requireAuth(),
  profileWriteLimit,
  updateProfileHandler,
);

usersRouter.put(
  "/me/avatar",
  requireAuth(),
  avatarUploadLimit,
  readAvatarBody,
  avatarBodyError,
  replaceAvatarHandler,
);
usersRouter.delete(
  "/me/avatar",
  requireAuth(),
  profileWriteLimit,
  removeAvatarHandler,
);

usersRouter.get(
  "/me/notification-preferences",
  requireAuth(),
  notificationRoles,
  getNotificationPreferencesHandler,
);
usersRouter.patch(
  "/me/notification-preferences",
  requireAuth(),
  notificationRoles,
  profileWriteLimit,
  updateNotificationPreferencesHandler,
);

usersRouter.get(
  "/me/addresses",
  requireAuth(),
  buyersOnly,
  listAddressesHandler,
);
usersRouter.post(
  "/me/addresses",
  requireAuth(),
  buyersOnly,
  profileWriteLimit,
  createAddressHandler,
);
usersRouter.patch(
  "/me/addresses/:id",
  requireAuth(),
  buyersOnly,
  profileWriteLimit,
  updateAddressHandler,
);
usersRouter.post(
  "/me/addresses/:id/default",
  requireAuth(),
  buyersOnly,
  profileWriteLimit,
  setDefaultAddressHandler,
);
usersRouter.delete(
  "/me/addresses/:id",
  requireAuth(),
  buyersOnly,
  profileWriteLimit,
  deleteAddressHandler,
);
