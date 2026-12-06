import Link from "next/link";
import { Role } from "@prisma/client";
import { requireRole } from "@/lib/auth-helpers";
import { db } from "@/lib/db";
import { FacultySectionNav } from "@/components/admin/FacultySectionNav";

export const metadata = {
  title: "Faculty Job Applications | Admin",
  description: "Review faculty job applications, applicant qualifications, teaching experience and contact details.",
};

export default async function FacultyApplicationsPage({ searchParams }: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  await requireRole(Role.ADMIN);
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 150) : "";
  const page = Math.max(1, Number.parseInt(params.page || "1", 10) || 1);
  const where = q ? { OR: [
    { name: { contains: q, mode: "insensitive" as const } },
    { email: { contains: q, mode: "insensitive" as const } },
    { phone: { contains: q } },
  ] } : {};
  const count = await db.facultyJobApplication.count({ where });
  const lastPage = Math.max(1, Math.ceil(count / 30));
  const currentPage = Math.min(page, lastPage);
  const applications = await db.facultyJobApplication.findMany({
    where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (currentPage - 1) * 30, take: 30,
    select: { id: true, name: true, email: true, qualification: true, experience: true, createdAt: true, legacySummary: true },
  });
  const pageHref = (number: number) => `/admin/teachers/applications?${new URLSearchParams({ q, page: String(number) })}`;
  return <div className="space-y-6">
    <FacultySectionNav applications />
    <div>
      <h1 className="text-3xl font-semibold text-heading">Faculty Job Applications</h1>
      <p className="mt-2 text-sm text-body">Applicants who submitted the faculty form. Teacher registrations appear in Registered Teachers.</p>
    </div>
    <form className="flex gap-3" action="/admin/teachers/applications">
      <input name="q" aria-label="Search applications" defaultValue={q} placeholder="Name, email or phone" className="min-w-0 flex-1 rounded-xl border border-primary/15 bg-white px-4 py-3 text-sm" />
      <button className="rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-white">Search</button>
    </form>
    <p className="text-sm text-body">{count} application{count === 1 ? "" : "s"}</p>
    <div className="space-y-3">
      {applications.map(application => <Link key={application.id} href={`/admin/teachers/applications/${application.id}`}
        className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-white p-5 shadow-sm hover:bg-primary/5">
        <div className="min-w-0">
          <h2 className="font-semibold text-heading">{application.name}</h2>
          <p className="break-all text-sm text-body">{application.email || "Email not available"}</p>
          <p className="mt-1 text-xs text-body-muted">{application.legacySummary ? "Earlier application · saved notification details" : [application.qualification, application.experience].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="text-right text-xs text-body">
          <p>{application.createdAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" })}</p>
          <span className="mt-2 inline-block font-semibold text-primary">View application →</span>
        </div>
      </Link>)}
      {!count && <p className="rounded-2xl bg-white p-6 text-body">{q ? "No applications match your search." : "No faculty job applications yet."}</p>}
    </div>
    {lastPage > 1 && <nav aria-label="Application pages" className="flex items-center justify-between text-sm text-primary">
      {currentPage > 1 ? <Link href={pageHref(currentPage - 1)}>← Previous</Link> : <span />}
      <span>Page {currentPage} of {lastPage}</span>
      {currentPage < lastPage ? <Link href={pageHref(currentPage + 1)}>Next →</Link> : <span />}
    </nav>}
  </div>;
}
