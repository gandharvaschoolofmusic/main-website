"use client";

import { usePathname } from "next/navigation";

/** Reserve the header while session validation streams, without showing signed-out controls. */
export function NavbarFallback() {
  const pathname = usePathname();
  if (pathname === "/recording/lesson") return null;
  const dashboard = /^\/(admin|teacher|student|classroom|lesson|dashboard)(\/|$)/.test(pathname);
  return <div aria-hidden="true" className={dashboard ? "sticky top-0 z-50 h-16 bg-primary" : "fixed inset-x-0 top-0 z-50 h-20 bg-primary"} />;
}
