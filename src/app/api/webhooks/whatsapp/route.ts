import { db } from "@/lib/db";
import { after } from "next/server";
import { notifyStaff } from "@/lib/whatsapp/push";
import { cloudConfig } from "@/lib/whatsapp/cloud";
import { receive, verifySubscription } from "@/lib/whatsapp/webhook";

export const runtime = "nodejs";

export function GET(request: Request) {
  const { config } = cloudConfig();
  return config
    ? verifySubscription(request.url, config)
    : new Response(null, { status: 503 });
}

export async function POST(request: Request) {
  const { config } = cloudConfig();
  if (!config) return new Response(null, { status: 503 });
  try {
    const status = await receive(db, request, config, (keys) => {
      after(async () => {
        await notifyStaff(db, config, keys);
      });
    });
    return new Response(null, { status });
  } catch {
    return new Response(null, { status: 503 });
  }
}
