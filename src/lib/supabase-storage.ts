import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { logger } from "@/lib/logger";
import { recordingS3Object } from "@/lib/recording-s3";
import { attachmentDisposition, downloadFilename } from "@/lib/download";

export type StorageBucket = "chat-attachments" | "resources" | "recordings";

export type StorageUploadResult = {
  fileId: string;
  fileName: string;
  fileUrl: string;
  fileSizeBytes: number;
  mimeType: string;
  storageBackend: "SUPABASE_STORAGE";
};

// ─── Supabase Client (for Storage Buckets) ───────────────────────────────────

let cachedSupabase: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (cachedSupabase) return cachedSupabase;

  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    "https://xopunboicdymbwdmxvnu.supabase.co";

  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY;

  if (!url || !key) {
    return null;
  }

  try {
    // Legacy JWT keys identify their issuing project. Never send another
    // project's service credential to this endpoint. Opaque keys are checked by Storage.
    if (key.startsWith("eyJ")) {
      const { ref } = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString());
      const host = new URL(url).hostname;
      if (ref && host.endsWith(".supabase.co") && host !== `${ref}.supabase.co`) {
        logger.warn("Supabase Storage key and URL belong to different projects");
        return null;
      }
    }
    cachedSupabase = createClient(url, key, {
      auth: { persistSession: false },
    });
    return cachedSupabase;
  } catch (err) {
    logger.warn({ err }, "Could not initialize Supabase JS client");
    return null;
  }
}

// ─── Check Configuration ─────────────────────────────────────────────────────
/** Resolve stored object references at playback time, including private buckets. */
export async function recordingPlaybackUrl(stored: string, options?: { download: string }) {
  const project = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  if (!project || !URL.canParse(stored)) return stored;
  const url = new URL(stored);
  if (url.origin !== new URL(project).origin) return stored;
  const object = url.pathname.match(/^\/storage\/v1\/(?:object\/(?:public|sign|authenticated)|s3)\/([^/]+)\/(.+)$/);
  if (!object) return stored;
  const bucket = decodeURIComponent(object[1]);
  const path = decodeURIComponent(object[2]);
  const s3 = recordingS3Object(bucket, path);
  if (s3) {
    const head = await s3.client.fetch(s3.url, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (head.ok && Number(head.headers.get("content-length")) > 0) {
      s3.url.searchParams.set("X-Amz-Expires", "7200");
      if (options) s3.url.searchParams.set("response-content-disposition", attachmentDisposition(options.download));
      return (await s3.client.sign(s3.url, { aws: { signQuery: true } })).url;
    }
    if (head.status === 404 || head.ok) return null;
    if (head.status !== 401 && head.status !== 403) throw new Error("Recording storage could not be reached");
  }
  const client = getSupabaseClient();
  const signed = await client?.storage.from(bucket).createSignedUrl(path, 7200, options ? { download: downloadFilename(options.download) } : undefined);
  if (signed?.data?.signedUrl) return signed.data.signedUrl;
  // Read-only public deployments may serve files without permission to sign them.
  const publicUrl = new URL(`/storage/v1/object/public/${object[1]}/${object[2]}`, url.origin);
  if (options) publicUrl.searchParams.set("download", downloadFilename(options.download));
  const response = await fetch(publicUrl, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (response.ok) return publicUrl.href;
  if (response.status === 400 || response.status === 404) return null;
  throw new Error("Storage is temporarily unavailable");
}

export function isStorageConfigured(): boolean {
  return !!(
    (process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_SERVICE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY) &&
    (process.env.NEXT_PUBLIC_SUPABASE_URL ||
      process.env.SUPABASE_URL ||
      "https://xopunboicdymbwdmxvnu.supabase.co")
  );
}

// ─── Upload to Supabase File Storage (Bucket) ────────────────────────────────

export async function uploadToSupabase(
  fileBuffer: Buffer,
  fileName: string,
  mimeType: string,
  options?: {
    bucket?: StorageBucket | string;
    preserveExactName?: boolean;
    directory?: string;
  },
): Promise<StorageUploadResult> {
  let bucket = options?.bucket || "resources";
  const sanitized = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const baseName = options?.preserveExactName
    ? sanitized
    : `${Date.now()}_${sanitized}`;
  if (options?.directory && !/^[a-zA-Z0-9_-]+$/.test(options.directory)) throw new Error("Invalid upload directory");
  const finalName = options?.directory ? `${options.directory}/${baseName}` : baseName;

  if (bucket === "recordings") {
    const s3 = recordingS3Object(bucket, finalName);
    if (s3) {
      const upload = await s3.client.fetch(s3.url, { method: "PUT", body: new Uint8Array(fileBuffer),
        headers: { "Content-Type": mimeType }, signal: AbortSignal.timeout(30000) });
      if (!upload.ok) throw new Error(`Recording storage rejected the upload (HTTP ${upload.status}).`);
      return { fileId: `${bucket}:${finalName}`, fileName: finalName, fileUrl: s3.reference,
        fileSizeBytes: fileBuffer.length, mimeType, storageBackend: "SUPABASE_STORAGE" };
    }
  }

  const client = getSupabaseClient();
  if (!client) {
    throw new Error(
      "Supabase File Storage credentials are not configured in environment variables.",
    );
  }

  // Upload directly to Supabase File Storage Bucket
  let { data, error } = await client.storage
    .from(bucket)
    .upload(finalName, fileBuffer, {
      contentType: mimeType || "application/octet-stream",
      upsert: true,
    });

  // If Bucket not found, attempt auto-creation or fallback to available bucket
  if (bucket !== "recordings" && error && (error.message?.toLowerCase().includes("bucket not found") || (error as any).statusCode === "404" || (error as any).statusCode === 404)) {
    logger.warn({ bucket, error: error.message }, "Target bucket not found, attempting auto-creation");

    try {
      const { error: createErr } = await client.storage.createBucket(bucket, {
        public: true,
      });

      if (!createErr) {
        const retry = await client.storage
          .from(bucket)
          .upload(finalName, fileBuffer, {
            contentType: mimeType || "application/octet-stream",
            upsert: true,
          });
        data = retry.data;
        error = retry.error;
      }
    } catch (createCatch) {
      logger.warn({ createCatch }, "Auto-create bucket failed");
    }

    // If still error, inspect available buckets in project and use one of them
    if (error) {
      try {
        const { data: buckets } = await client.storage.listBuckets();
        if (buckets && buckets.length > 0) {
          const alternate =
            buckets.find((b) => b.name === "resources" || b.name === "chat-attachments" || b.name === "recordings") ||
            buckets[0];
          if (alternate && alternate.name !== bucket) {
            logger.info({ fromBucket: bucket, fallbackBucket: alternate.name }, "Retrying upload with existing bucket");
            const altUpload = await client.storage
              .from(alternate.name)
              .upload(finalName, fileBuffer, {
                contentType: mimeType || "application/octet-stream",
                upsert: true,
              });
            if (altUpload.data?.path) {
              data = altUpload.data;
              error = null;
              bucket = alternate.name as StorageBucket;
            }
          }
        }
      } catch (listErr) {
        logger.warn({ listErr }, "Could not list fallback buckets");
      }
    }
  }

  if (error || !data?.path) {
    logger.error(
      { error: error?.message, bucket, fileName: finalName },
      "Supabase File Storage bucket upload failed",
    );
    throw new Error(
      error?.message || "Failed to upload file to Supabase File Storage.",
    );
  }

  const { data: publicUrlData } = client.storage
    .from(bucket)
    .getPublicUrl(data.path);

  const fileUrl =
    publicUrlData?.publicUrl ||
    `https://xopunboicdymbwdmxvnu.supabase.co/storage/v1/object/public/${bucket}/${encodeURIComponent(data.path)}`;

  logger.info(
    { bucket, path: data.path, fileName: finalName, fileUrl },
    "File successfully uploaded to Supabase File Storage bucket",
  );

  return {
    fileId: `${bucket}:${data.path}`,
    fileName: finalName,
    fileUrl,
    fileSizeBytes: fileBuffer.length,
    mimeType,
    storageBackend: "SUPABASE_STORAGE",
  };
}

// LiveKit fileId identifies an egress job. Only the stored object URL contains
// the full directory and filename, including the unique upload prefix.
export function recordingObjectPath(stored: string) {
  const project = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  if (!project || !URL.canParse(stored)) return null;
  const url = new URL(stored);
  const origin = new URL(project);
  const storageOrigin = new URL(project);
  storageOrigin.hostname = origin.hostname.replace(/\.supabase\.co$/, ".storage.supabase.co");
  if (url.origin !== origin.origin && url.origin !== storageOrigin.origin) return null;
  const match = url.pathname.match(/^\/storage\/v1\/(?:object\/(?:public|sign|authenticated)|s3)\/([^/]+)\/(.+)$/);
  if (!match) return null;
  const bucket = decodeURIComponent(match[1]);
  const configured = process.env.LIVEKIT_S3_BUCKET || process.env.SUPABASE_S3_BUCKET || process.env.S3_BUCKET || "recordings";
  if (bucket !== configured && bucket !== "recordings") return null;
  const path = decodeURIComponent(match[2]);
  if (path.split("/").some(part => !part || part === "." || part === "..") || !/\.(mp4|webm)$/i.test(path)) return null;
  return { bucket, path };
}

export async function deleteRecordingObject(stored: string): Promise<void> {
  const object = recordingObjectPath(stored);
  if (!object) throw new Error("Unrecognized recording storage path");
  const { bucket, path } = object;
  const target = recordingS3Object(bucket, path);
  if (target) {
    const request = (method: "DELETE" | "HEAD") => target.client.fetch(target.url, {
      method, signal: AbortSignal.timeout(8000), cache: "no-store",
    });
    const deletion = await request("DELETE");
    if (!deletion.ok && deletion.status !== 404) throw new Error(`Recording delete failed (HTTP ${deletion.status})`);
    const check = await request("HEAD");
    if (check.status !== 404) throw new Error(`Could not verify recording removal (HTTP ${check.status})`);
    return;
  }
  const client = getSupabaseClient();
  if (!client) throw new Error("Recording storage unavailable");
  const { data, error } = await client.storage.from(bucket).remove([path]);
  if (error || !data?.some(item => item.name === path)) throw new Error("Storage did not confirm recording removal");
}

// ─── Delete File from Supabase File Storage Bucket ───────────────────────────

export async function deleteFromSupabase(
  fileId: string,
  bucket?: StorageBucket,
): Promise<boolean> {
  if (!fileId) return false;

  const client = getSupabaseClient();
  if (!client) return false;

  let targetBucket: string = bucket || "resources";
  let targetPath: string = fileId;

  if (fileId.includes(":")) {
    const parts = fileId.split(":");
    targetBucket = parts[0];
    targetPath = parts.slice(1).join(":");
  }

  try {
    const { error } = await client.storage
      .from(targetBucket)
      .remove([targetPath]);

    if (error) {
      logger.warn(
        { error: error.message, bucket: targetBucket, path: targetPath },
        "Could not delete file from Supabase File Storage bucket",
      );
      return false;
    }

    logger.info(
      { bucket: targetBucket, path: targetPath },
      "File deleted from Supabase File Storage bucket",
    );
    return true;
  } catch (err) {
    logger.warn({ err, fileId }, "Exception deleting from Supabase File Storage");
    return false;
  }
}
