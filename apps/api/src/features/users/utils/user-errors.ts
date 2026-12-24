import { AppError } from "../../../errors/app-error.ts";

export const avatarUnsupportedType = () =>
  new AppError(415, "AVATAR_UNSUPPORTED_TYPE", "Use a JPEG, PNG or WebP image");

export const avatarTooLarge = () =>
  new AppError(413, "AVATAR_TOO_LARGE", "Image must be 5 MB or less");

export const avatarInvalidImage = (cause?: unknown) =>
  new AppError(400, "AVATAR_INVALID_IMAGE", "The image could not be read", {
    cause,
  });

export const avatarTooSmall = () =>
  new AppError(
    400,
    "AVATAR_TOO_SMALL",
    "Image must be at least 128 × 128 pixels",
  );

export const avatarNotSet = () =>
  new AppError(404, "AVATAR_NOT_SET", "No profile photo to remove");

export const avatarChangedMeanwhile = () =>
  new AppError(
    409,
    "AVATAR_CHANGED_MEANWHILE",
    "Your photo changed at the same time, try again",
  );

export const addressesBuyersOnly = () =>
  new AppError(
    403,
    "ADDRESSES_BUYERS_ONLY",
    "Only buyers have delivery addresses",
  );

export const addressNotFound = () =>
  new AppError(404, "ADDRESS_NOT_FOUND", "Address not found");

export const addressLimitReached = () =>
  new AppError(409, "ADDRESS_LIMIT_REACHED", "You can save up to 10 addresses");

export const addressOutsideZone = () =>
  new AppError(422, "ADDRESS_OUTSIDE_ZONE", "This location is outside Goma");

export const notificationsNotAvailable = () =>
  new AppError(
    403,
    "NOTIFICATIONS_NOT_AVAILABLE",
    "Notification preferences are not available for this account",
  );
