import { db } from "@/lib/db";
import { cloudConfig } from "@/lib/whatsapp/cloud";
import { runAutomations } from "@/lib/whatsapp/scheduler";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== "Bearer " + secret)
    return new Response(null, { status: 401 });
  if (
    process.env.WHATSAPP_SEND_ENABLED !== "true" ||
    process.env.WHATSAPP_AUTOMATION_ENABLED !== "true"
  )
    return Response.json({ disabled: true });
  const { config } = cloudConfig();
  if (!config) return Response.json({ configured: false }, { status: 503 });
  try {
    return Response.json(await runAutomations(db, config));
  } catch {
    return Response.json({ error: "Scheduler unavailable" }, { status: 503 });
  }
}
