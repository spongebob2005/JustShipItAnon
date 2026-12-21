import type { Metadata } from "next";
import { ProjectView } from "@/components/project-view";
import { requireUser } from "@/lib/auth";
import { projectFor } from "@/lib/queries";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const user = await requireUser("portal");
  return { title: (await projectFor(user, Number((await params).id), "portal")).name };
}

export default async function ClientProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; messages?: string; deliverables?: string }>;
}) {
  const user = await requireUser("portal");
  const project = await projectFor(user, Number((await params).id), "portal");
  return <ProjectView project={project} user={user} area="portal" shown={await searchParams} />;
}
