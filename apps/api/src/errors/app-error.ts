export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(
    status: number,
    code: string,
    message: string,
    options: { details?: unknown; cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = options.details;
  }
}

export const badRequest = (
  message = "Bad request",
  code = "BAD_REQUEST",
  details?: unknown,
) => new AppError(400, code, message, { details });

export const unauthorized = (
  message = "Authentication required",
  code = "UNAUTHORIZED",
) => new AppError(401, code, message);

export const forbidden = (message = "Forbidden", code = "FORBIDDEN") =>
  new AppError(403, code, message);

export const notFound = (message = "Not found", code = "NOT_FOUND") =>
  new AppError(404, code, message);

export const conflict = (
  message = "Conflict",
  code = "CONFLICT",
  details?: unknown,
) => new AppError(409, code, message, { details });
