import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "node:crypto";
import { z } from "zod";

const numeric = z.string().regex(/^\d{1,30}$/);
const settings = z.object({
  WHATSAPP_PHONE_NUMBER_ID: numeric,
  WHATSAPP_BUSINESS_ACCOUNT_ID: numeric,
  WHATSAPP_VERIFY_TOKEN: z.string().trim().min(16),
  WHATSAPP_APP_SECRET: z.string().trim().min(16),
  WHATSAPP_DATA_KEY: z.string().regex(/^[0-9a-f]{64}$/i),
  WHATSAPP_GRAPH_VERSION: z.string().regex(/^v\d+\.\d+$/),
  WHATSAPP_ACCESS_TOKEN: z.string().trim().min(16),
});
export type CloudConfig = z.infer<typeof settings>;

export function cloudConfig() {
  const result = settings.safeParse(process.env);
  if (!result.success)
    return {
      missing: result.error.issues.map((i) => String(i.path[0])),
      config: null,
    };
  return { missing: [], config: result.data };
}

export function chatKey(c: CloudConfig, sender: string) {
  return createHmac("sha256", Buffer.from(c.WHATSAPP_DATA_KEY, "hex"))
    .update("chat:" + c.WHATSAPP_PHONE_NUMBER_ID + ":" + sender)
    .digest("hex");
}

export function seal(c: CloudConfig, context: string, value: unknown) {
  const iv = randomBytes(12);
  const cipher = createCipheriv(
    "aes-256-gcm",
    Buffer.from(c.WHATSAPP_DATA_KEY, "hex"),
    iv,
  );
  cipher.setAAD(Buffer.from(context));
  const body = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

export function unseal(
  c: CloudConfig,
  context: string,
  encoded: string,
): unknown {
  const raw = Buffer.from(encoded, "base64");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    Buffer.from(c.WHATSAPP_DATA_KEY, "hex"),
    raw.subarray(0, 12),
  );
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(raw.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([cipher.update(raw.subarray(28)), cipher.final()]).toString(
      "utf8",
    ),
  );
}

export function graph(
  c: CloudConfig,
  path: string,
  body?: unknown,
  objectId = c.WHATSAPP_PHONE_NUMBER_ID,
) {
  if (!/^\d+$/.test(objectId)) throw new Error("Invalid Graph object");
  return fetch(
    "https://graph.facebook.com/" +
      c.WHATSAPP_GRAPH_VERSION +
      "/" +
      objectId +
      path,
    {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + c.WHATSAPP_ACCESS_TOKEN,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10000),
      redirect: "error",
      cache: "no-store",
    },
  );
}
