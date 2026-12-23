import { lt } from "drizzle-orm";

import type { AiImage } from "../ai/provider";
import { systemDb } from "../db/request";
import { textPicture } from "../db/schema";
import { env } from "../env";
import { imageType } from "../recipes/photos";
import { MAX_PICTURE_BYTES, type IncomingPicture } from "./channel";

/** Most pictures looked at in one text. */
const MAX_PICTURES = 3;

/** What stands for the words of a text that is only a picture, in conversations. */
export const PICTURE = "(a picture)";

/** Fetches a text's pictures. `missed` says that some couldn't be had, or aren't a kind that can be shown. */
export async function loadPictures(pictures: IncomingPicture[]): Promise<{ images: AiImage[]; missed: boolean }> {
  const loaded = await Promise.all(pictures.slice(0, MAX_PICTURES).map((load) => load().catch(() => null)));
  // Its own bytes say what it is, whatever the sender calls it: only real pictures are kept and shown.
  const images = loaded.flatMap((data) => {
    const mediaType = data && data.length <= MAX_PICTURE_BYTES ? imageType(data) : null;
    return data && mediaType ? [{ mediaType, data }] : [];
  });
  return { images, missed: images.length < pictures.length };
}

/** Forgets pictures kept for longer than TEXT_PICTURE_DAYS. */
export async function forgetOldPictures(now = new Date()): Promise<void> {
  if (env.TEXT_PICTURE_DAYS === 0) return;
  await systemDb.delete(textPicture).where(lt(textPicture.createdAt, new Date(now.getTime() - env.TEXT_PICTURE_DAYS * 24 * 60 * 60 * 1000)));
}
