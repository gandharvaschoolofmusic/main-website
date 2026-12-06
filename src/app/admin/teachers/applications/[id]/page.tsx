import Link from "next/link";
import { notFound } from "next/navigation";
import { Role } from "@prisma/client";
import { requireRole } from "@/lib/auth-helpers";
import { db } from "@/lib/db";
import { FacultySectionNav } from "@/components/admin/FacultySectionNav";

export const metadata = { title: "Faculty Application Details | Admin", description: "Review a submitted faculty application and the applicant's teaching credentials." };

export default async function FacultyApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(Role.ADMIN);
  const { id } = await params;
  const application = await db.facultyJobApplication.findUnique({ where: { id } });
  if (!application) notFound();
  const fields = [
    ["Email", application.email], ["Phone", application.phone], ["Gender", application.gender],
    ["Highest qualification", application.qualification], ["Teaching experience", application.experience],
    ["English proficiency", application.english], ["Certifications", application.certificates.join(", ")],
    ["Home studio setup", application.setup],
  ];
  return <div className="space-y-6">
    <FacultySectionNav applications />
    <Link href="/admin/teachers/applications" className="inline-block text-sm font-semibold text-primary">← All job applications</Link>
    <article className="space-y-6 rounded-2xl bg-white p-6 shadow-sm">
      <header>
        <h1 className="text-2xl font-semibold text-heading">{application.name}</h1>
        <p className="mt-2 text-sm text-body">Submitted {application.createdAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} IST</p>
      </header>
      {application.legacySummary && <section className="space-y-2 rounded-xl bg-amber-50 p-4 text-sm text-amber-950">
        <h2 className="font-semibold">Earlier application</h2>
        <p>These details were recovered from the original notification. The complete form was not saved in the portal; other fields are unavailable.</p>
        <p className="whitespace-pre-wrap break-words">{application.legacySummary}</p>
      </section>}
      <dl className="grid gap-6 sm:grid-cols-2">
        {fields.map(([label, value]) => <div key={label}>
          <dt className="text-xs font-semibold text-body-muted">{label}</dt>
          <dd className="mt-1 whitespace-pre-wrap break-words text-sm text-heading">{value || (application.legacySummary ? "Not available in saved notification" : "Not provided")}</dd>
        </div>)}
      </dl>
    </article>
  </div>;
}
