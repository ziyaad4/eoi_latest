import type { ReactNode } from "react";
import type { StaffRole } from "../generated/prisma/client";
import StaffHeader from "./StaffHeader";
import WorkspaceSidebar from "./WorkspaceSidebar";

export default function WorkspaceShell({
  children,
  staff,
}: {
  children: ReactNode;
  staff: { fullName: string; image?: string | null; role: StaffRole; roles: StaffRole[] };
}) {
  return (
    <div className="workspace-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <WorkspaceSidebar roles={staff.roles} fullName={staff.fullName} />
      <div className="workspace-main">
        <StaffHeader fullName={staff.fullName} role={staff.role} image={staff.image} />
        <div className="workspace-content" id="main-content" tabIndex={-1}>{children}</div>
      </div>
    </div>
  );
}
