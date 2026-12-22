import Link from "next/link";
import { day, pct, projectCode, projectStatus } from "@/lib/format";
import type { ProjectRow } from "@/lib/types";
import { Badge, Empty, Progress } from "./ui";

export function ProjectTable({ projects, base }: { projects: ProjectRow[]; base: "/studio/projects" | "/portal/projects" }) {
  if (projects.length === 0) return <Empty>No projects yet.</Empty>;
  return (
    <div className="card scroll-x relative">
      <table className="table min-w-[720px]">
        <thead>
          <tr>
            <th>Project</th>
            {base === "/studio/projects" && <th>Client</th>}
            <th>Status</th>
            <th className="w-36">Progress</th>
            <th>Ship date</th>
            <th>Waiting</th>
          </tr>
        </thead>
        <tbody>
          {projects.map((p) => {
            const st = projectStatus[p.status];
            const progress = pct(p.milestones_done, p.milestones_total);
            return (
              <tr key={p.id} className="hover:bg-paper-2">
                <td>
                  <Link href={`${base}/${p.id}`} className="group block">
                    <span className="font-mono text-xs text-signal-text">{projectCode(p.id)}</span>
                    <span className="block font-bold group-hover:underline">{p.name}</span>
                  </Link>
                </td>
                {base === "/studio/projects" && <td>{p.client_company ?? p.client_name}</td>}
                <td><Badge tone={st.tone}>{st.label}</Badge></td>
                <td>
                  <div className="flex items-center gap-2">
                    <Progress value={progress} />
                    <span className="w-9 text-right font-mono text-xs">{progress}%</span>
                  </div>
                </td>
                <td className="whitespace-nowrap font-mono text-xs">{day(p.due_date)}</td>
                <td>
                  {p.awaiting_review > 0 ? <Badge tone="warn">{p.awaiting_review} review</Badge> : <span className="text-muted">—</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
