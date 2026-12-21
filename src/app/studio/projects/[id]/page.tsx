import type { Metadata } from "next";
import { ProjectView } from "@/components/project-view";
import { requireUser } from "@/lib/auth";
import { projectFor } from "@/lib/queries";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const user = await requireUser("studio");
  return { title: (await projectFor(user, Number((await params).id), "studio")).name };
}

export default async function StudioProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; messages?: string; deliverables?: string }>;
}) {
  const user = await requireUser("studio");
  const project = await projectFor(user, Number((await params).id), "studio");
  return <ProjectView project={project} user={user} area="studio" shown={await searchParams} />;
}
