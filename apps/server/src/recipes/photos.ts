import { MAX_PHOTO_BYTES, MAX_PHOTO_PAGES, MAX_PHOTOS_BYTES } from "@homefarer/shared";

import { AiLimitReached } from "../ai/limit";
import { aiFailure, AiNoImages, type Ai, type AiImage } from "../ai/provider";

/** What a page photo is, from its first bytes, or null for anything that isn't a JPEG, PNG or WebP. */
export function imageType(bytes: Uint8Array): AiImage["mediaType"] | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

/**
 * The page photos in an upload (form fields "page", in order), checked, or
 * what's wrong with them. They're only held in memory for the request.
 * `what` is what they should show: "recipe", "letter".
 */
export async function pagePhotos(
  req: Request,
  what: string,
): Promise<{ images: AiImage[]; form: FormData } | { error: string; status: 400 | 413 }> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_PHOTOS_BYTES + 64 * 1024) {
    return { error: "Those photos are too big together", status: 413 };
  }
  const form = await req.formData().catch(() => null);
  const files = (form?.getAll("page") ?? []).filter((f): f is File => f instanceof File);
  if (!form || files.length === 0) return { error: `Add a photo of the ${what}`, status: 400 };
  if (files.length > MAX_PHOTO_PAGES) return { error: `Up to ${MAX_PHOTO_PAGES} pages at a time`, status: 400 };
  const images: AiImage[] = [];
  for (const [n, file] of files.entries()) {
    if (file.size > MAX_PHOTO_BYTES) return { error: `Page ${n + 1} is too big`, status: 413 };
    const data = new Uint8Array(await file.arrayBuffer());
    const mediaType = imageType(data);
    if (!mediaType) return { error: `Page ${n + 1} isn't a photo the app can read (JPEG, PNG or WebP)`, status: 400 };
    images.push({ mediaType, data });
  }
  return { images, form };
}

/** What to tell the person when the AI couldn't read their photos. `where` is for the server's log. */
export function photosFailure(ai: Ai, where: string, e: unknown): { error: string; code: "ai_no_images" | "ai_failed"; status: 422 | 429 | 502 } {
  const reason = aiFailure(ai, where, e);
  if (e instanceof AiNoImages) {
    return { error: "Your household's AI model can't read pictures. Pick one that can in Household › AI.", code: "ai_no_images", status: 422 };
  }
  if (e instanceof AiLimitReached) return { error: reason, code: "ai_failed", status: 429 };
  return { error: "Couldn't reach the AI to read your photos. Try again in a moment.", code: "ai_failed", status: 502 };
}
