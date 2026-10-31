import { redirect } from "next/navigation";
import { connection } from "next/server";
import WorkspaceShell from "../../components/WorkspaceShell";
import { getCurrentStaff } from "../../lib/current-staff";

export const instant = false;

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  return <WorkspaceShell staff={staff}>{children}</WorkspaceShell>;
}
