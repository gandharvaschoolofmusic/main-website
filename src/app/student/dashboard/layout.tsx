import { getCurrentUser } from "@/lib/auth-helpers";
import { Role } from "@prisma/client";
import { redirect } from "next/navigation";
import { DashboardSidebar } from "@/components/dashboard/DashboardSidebar";
import { Suspense } from "react";
import { ProfileCompletionReminder } from "@/components/dashboard/ProfileCompletionReminder";

export const dynamic = "force-dynamic";

export default async function StudentDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?callbackUrl=/student/dashboard");
  }

  if (user.role !== Role.STUDENT) {
    redirect("/dashboard");
  }

  return (
    <div className="flex flex-col sm:flex-row min-h-[calc(100vh-4rem)] bg-gradient-to-b from-bg via-bg-alt/15 to-bg text-heading">
      <DashboardSidebar
        user={{
          name: user.name || "Student",
          email: user.email || "",
          image: user.image,
        }}
      />
      <main className="flex-1 overflow-y-auto px-4 py-6 md:p-8 min-w-0">
        <div className="max-w-6xl mx-auto space-y-6">{children}</div>
      </main>

      <Suspense fallback={null}><ProfileCompletionReminder userId={user.id} role="student" /></Suspense>
    </div>
  );
}

