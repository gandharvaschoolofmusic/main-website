import { getCurrentUser } from "@/lib/auth-helpers";
import { NavbarWrapper } from "./NavbarWrapper";
import { signOutAction } from "@/actions/auth";

export async function Navbar() {
  const user = await getCurrentUser();
  return <NavbarWrapper user={user ? {
    id: user.id, name: user.name, email: user.email, image: user.image,
    role: user.role, emailVerified: user.emailVerified, hasWhatsApp: !!user.whatsAppVersion,
  } : undefined} signOutAction={signOutAction} />;
}

