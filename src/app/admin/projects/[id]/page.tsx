import type { Metadata } from "next";
import { ProjectView } from "@/components/project-view";
import { requireUser } from "@/lib/auth";
import { projectFor } from "@/lib/queries";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const user = await requireUser("admin");
  return { title: projectFor(user, Number((await params).id)).name };
}

export default async function AdminProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("admin");
  const project = projectFor(user, Number((await params).id));
  return <ProjectView project={project} user={user} />;
}
