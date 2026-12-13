import type { ReactNode } from "react";

/**
 * Sign-in, sign-up and password reset depend on the session and on the query string (a signed-in visitor is sent on to
 * the cabinet, `?next=` is honoured), so they are never prerendered or cached, unlike the rest of the public site.
 */
export const dynamic = "force-dynamic";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return children;
}
