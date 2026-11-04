import { Storage } from "@google-cloud/storage";
import sharp from "sharp";
import { AppError } from "./openrouter";

// Replit's sidecar authentication; never use user-provided URLs or object paths.
export const objectStorageClient = new Storage({
  credentials: {
    audience: "replit",
    subject_token_type: "access_token",
    token_url: "http://127.0.0.1:1106/token",
    type: "external_account",
    credential_source: {
      url: "http://127.0.0.1:1106/credential",
      format: { type:"json", subject_token_field_name:"access_token" },
    },
    universe_domain:"googleapis.com",
  },
  projectId:"",
});
export function privateFile(id: string) {
  const dir = process.env.PRIVATE_OBJECT_DIR;
  if (!dir) throw new AppError(503, "Private image storage is not configured.");
  const [bucket, ...parts] = dir.replace(/^\//, "").split("/");
  return objectStorageClient.bucket(bucket!).file(`${parts.join("/")}/uploads/${id}`);
}
export async function uploadURL(id: string) {
  const file = privateFile(id);
  const response = await fetch("http://127.0.0.1:1106/object-storage/signed-object-url", {
    method:"POST", headers:{"Content-Type":"application/json"}, signal:AbortSignal.timeout(10000),
    body:JSON.stringify({bucket_name:file.bucket.name,object_name:file.name,method:"PUT",expires_at:new Date(Date.now()+300000).toISOString()}),
  });
  if (!response.ok) throw new AppError(503, "Private upload service unavailable.");
  const data = await response.json() as {signed_url:string};
  return data.signed_url;
}
export const MAX_IMAGE = 5 * 1024 * 1024;
export async function validateImage(bytes: Buffer, declaredType: string) {
  if (!bytes.length || bytes.length > MAX_IMAGE) throw new AppError(413,"Images must be no larger than 5 MB.");
  const png = bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if ((!png && !jpeg) || (declaredType === "image/png" ? !png : declaredType === "image/jpeg" ? !jpeg : true)) {
    throw new AppError(400,"Image content does not match a supported JPG or PNG.");
  }
  try {
    const image = sharp(bytes,{limitInputPixels:16_000_000,failOn:"warning",animated:false});
    const meta = await image.metadata();
    if ((meta.pages ?? 1) > 1 || !["png","jpeg"].includes(meta.format ?? "")) throw new Error("Unsupported image");
    // Full safe decode, resize for vision, remove metadata. Never execute embedded text/code.
    return await image.rotate().resize({width:2000,height:2000,fit:"inside",withoutEnlargement:true}).png().timeout({seconds:5}).toBuffer();
  } catch { throw new AppError(400,"Image is corrupt, unsupported, or exceeds safe decoding limits. Use a smaller JPG/PNG or type the problem."); }
}
export async function loadValidatedImage(id: string, size: number, type: string) {
  const file = privateFile(id);
  let metadata;
  try { [metadata] = await file.getMetadata(); } catch { throw new AppError(400,"Upload is missing. Select the image again."); }
  const actual = Number(metadata.size);
  if (actual > MAX_IMAGE || actual !== size) throw new AppError(413,"Uploaded image size does not match the reservation or exceeds 5 MB.");
  // Read a particular generation so a still-valid PUT URL cannot swap bytes mid-read.
  const version = file.bucket.file(file.name, {generation:metadata.generation});
  const chunks: Buffer[] = [];
  let total = 0;
  const stream = version.createReadStream();
  const timer = setTimeout(() => stream.destroy(new Error("Image read timeout")),10000);
  try {
    for await (const chunk of stream) {
      total += chunk.length;
      if (total > MAX_IMAGE) throw new AppError(413,"Image exceeds 5 MB.");
      chunks.push(chunk);
    }
    return await validateImage(Buffer.concat(chunks),type);
  } finally { clearTimeout(timer); stream.destroy(); }
}
