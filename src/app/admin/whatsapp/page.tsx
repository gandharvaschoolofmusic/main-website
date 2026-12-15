import { requireRole } from "@/lib/auth-helpers";
import { WhatsAppAccess } from "@/components/whatsapp/WhatsAppAccess";

export const metadata = { manifest: "/whatsapp-alerts/manifest.webmanifest" };
export const viewport = {
  themeColor: "#421475",
  interactiveWidget: "resizes-content" as const,
};

export default async function AdminWhatsAppPage({
  searchParams,
}: {
  searchParams: Promise<{
    view?: string;
    chat?: string;
    from?: string;
    to?: string;
    days?: string;
  }>;
}) {
  await requireRole("ADMIN");
  return <WhatsAppAccess params={await searchParams} />;
}
