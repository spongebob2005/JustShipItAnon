import { AppShell } from "@/components/app-shell";
import { requireUser } from "@/lib/auth";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser("client");
  return <AppShell user={user}>{children}</AppShell>;
}
