import { requireUser } from "@/lib/auth-helpers";
import { AdminSessionMonitor } from "@/components/auth/AdminSessionMonitor";
import { WhatsAppAccess } from "@/components/whatsapp/WhatsAppAccess";
import { redirect } from "next/navigation";

export const metadata = { manifest: "/whatsapp-alerts/manifest.webmanifest" };
export const viewport = {
  themeColor: "#421475",
  interactiveWidget: "resizes-content" as const,
};

export default async function WhatsAppPage({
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
  const user = await requireUser();
  if (user.role === "ADMIN")
    redirect(
      (await searchParams).view === "queries"
        ? "/admin/whatsapp?view=queries"
        : "/admin/whatsapp",
    );
  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-[#F8F7FC] p-4 sm:p-8">
      <AdminSessionMonitor />
      <div className="mx-auto max-w-7xl">
        <WhatsAppAccess params={await searchParams} />
      </div>
    </main>
  );
}
