import { AppShell } from "@/components/app-shell";
import { requireUser } from "@/lib/auth";

export default async function StudioLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser("studio");
  return <AppShell user={user} area="studio">{children}</AppShell>;
}
