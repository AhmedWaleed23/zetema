import { AppError } from "../../src/lib/openrouter";
import { validateImage, MAX_IMAGE } from "../../src/lib/private-images-real";

// In-memory stand-in for private App Storage in the local UI harness.
// The real size, signature and full-decode validation still runs on every image.
export { validateImage, MAX_IMAGE };
export const uploaded = new Map<string, Buffer>();
export async function uploadURL(id: string) { return `/api/e2e-upload/${id}`; }
export async function loadValidatedImage(id: string, size: number, type: string) {
  const bytes = uploaded.get(id);
  if (!bytes) throw new AppError(400, "Upload is missing. Select the image again.");
  if (bytes.length > MAX_IMAGE || bytes.length !== size) throw new AppError(413, "Uploaded image size does not match the reservation or exceeds 5 MB.");
  return validateImage(bytes, type);
}
