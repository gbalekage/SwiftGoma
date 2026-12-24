import sharp from "sharp";
import { AVATAR_POLICY } from "../features/users/config/users-policy.ts";
import {
  avatarInvalidImage,
  avatarTooSmall,
  avatarUnsupportedType,
} from "../features/users/utils/user-errors.ts";

const MAX_INPUT_PIXELS = 40_000_000;
const WEBP_QUALITY = 80;
const AVATAR_FORMATS: ReadonlySet<string> = new Set(["jpeg", "png", "webp"]);

async function readImage(input: Buffer) {
  try {
    const image = sharp(input, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: "error",
    });
    return { image, metadata: await image.metadata() };
  } catch (err) {
    throw avatarInvalidImage(err);
  }
}

export async function processAvatar(input: Buffer): Promise<Buffer> {
  const { image, metadata } = await readImage(input);

  if (!AVATAR_FORMATS.has(metadata.format)) throw avatarUnsupportedType();
  if (
    metadata.width < AVATAR_POLICY.minSide ||
    metadata.height < AVATAR_POLICY.minSide
  ) {
    throw avatarTooSmall();
  }

  try {
    return await image
      .rotate()
      .resize(AVATAR_POLICY.outputSide, AVATAR_POLICY.outputSide, {
        fit: "cover",
      })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer();
  } catch (err) {
    throw avatarInvalidImage(err);
  }
}
