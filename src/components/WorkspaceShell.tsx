import type { ReactNode } from "react";
import type { StaffRole } from "../generated/prisma/client";
import StaffHeader from "./StaffHeader";
import WorkspaceSidebar from "./WorkspaceSidebar";

export default function WorkspaceShell({
  children,
  staff,
}: {
  children: ReactNode;
  staff: { fullName: string; role: StaffRole };
}) {
  return (
    <div className="workspace-shell">
      <WorkspaceSidebar role={staff.role} fullName={staff.fullName} />
      <div className="workspace-main">
        <StaffHeader fullName={staff.fullName} role={staff.role} />
        <div className="workspace-content">{children}</div>
      </div>
    </div>
  );
}
