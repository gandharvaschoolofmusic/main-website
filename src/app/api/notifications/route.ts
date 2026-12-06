import { NextResponse } from "next/server";
import { getNotificationSnapshot } from "@/actions/notifications";

// A read-only GET does not queue behind client Server Actions (e.g. saving a form).
export async function GET() {
  const snapshot = await getNotificationSnapshot();
  return NextResponse.json(snapshot, { headers: { "Cache-Control": "private, no-store" } });
}
