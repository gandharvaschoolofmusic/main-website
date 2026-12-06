import Link from "next/link";

export function FacultySectionNav({ applications = false }: { applications?: boolean }) {
  return <nav aria-label="Faculty sections" className="flex flex-wrap gap-2">
    {[{ href: "/admin/teachers", label: "Registered Teachers", active: !applications },
      { href: "/admin/teachers/applications", label: "Job Applications", active: applications }].map(item => (
      <Link key={item.href} href={item.href} aria-current={item.active ? "page" : undefined}
        className={`rounded-full px-4 py-2 text-sm font-semibold ${item.active ? "bg-primary text-white" : "bg-primary/5 text-primary hover:bg-primary/10"}`}>
        {item.label}
      </Link>
    ))}
  </nav>;
}
