import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";

export default NextAuth(authConfig).auth;

export const config = {
  matcher: [
    // Only routes with authentication/redirect rules need session middleware.
    // Public pages and media (including AVIF, fonts and audio) bypass this hop.
    "/admin/:path*",
    "/teacher/:path*",
    "/student/:path*",
    "/lesson/:path*",
    "/dashboard/:path*",
    "/login",
    "/signup",
    "/forgot-password",
    "/reset-password",
  ],
};
