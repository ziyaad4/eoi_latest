"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { StaffRole } from "../generated/prisma/client";

type Item = { label: string; href: string; mark: string };
type Group = { label: string; items: Item[] };

const roleLabels: Record<StaffRole, string> = {
  ADMIN: "Administrator",
  SALES_EXECUTIVE: "Sales executive",
  SALES_MANAGER: "Sales manager",
  FINANCE: "Finance",
};

const navigation: Record<StaffRole, Group[]> = {
  ADMIN: [
    { label: "Workspace", items: [{ label: "Overview", href: "/admin", mark: "⌂" }] },
    { label: "Property operations", items: [
      { label: "Projects & towers", href: "/admin/projects", mark: "⌂" },
      { label: "Inventory", href: "/admin/inventory", mark: "▦" },
      { label: "Business settings", href: "/admin/settings", mark: "⚙" },
    ]},
    { label: "People", items: [{ label: "Staff & access", href: "/admin/staff", mark: "♙" }] },
  ],
  SALES_EXECUTIVE: [
    { label: "Workspace", items: [{ label: "Overview", href: "/sales", mark: "⌂" }] },
    { label: "Sales pipeline", items: [
      { label: "New enquiry", href: "/sales/enquiries/new", mark: "+" },
      { label: "My EOIs", href: "/sales/eois", mark: "▤" },
      { label: "Payments", href: "/sales/payments", mark: "₹" },
      { label: "Approvals", href: "/sales/approvals", mark: "✓" },
    ]},
  ],
  SALES_MANAGER: [
    { label: "Workspace", items: [{ label: "Overview", href: "/sales/manager", mark: "⌂" }] },
    { label: "Team operations", items: [
      { label: "Team members", href: "/sales/manager/team", mark: "♙" },
      { label: "Team enquiries", href: "/sales/manager/enquiries", mark: "▤" },
      { label: "Team EOIs", href: "/sales/manager/eois", mark: "▦" },
      { label: "Approvals queue", href: "/sales/manager/approvals", mark: "✓" },
    ]},
    { label: "Sales pipeline", items: [
      { label: "New enquiry", href: "/sales/enquiries/new", mark: "+" },
      { label: "Payments", href: "/sales/payments", mark: "₹" },
      { label: "Request approval", href: "/sales/approvals", mark: "↗" },
    ]},
  ],
  FINANCE: [
    { label: "Workspace", items: [{ label: "Overview", href: "/finance", mark: "⌂" }] },
    { label: "Finance operations", items: [{ label: "Payment review", href: "/finance/payments", mark: "₹" }] },
  ],
};

export default function WorkspaceSidebar({ role, fullName }: { role: StaffRole; fullName: string }) {
  const pathname = usePathname();
  const groups = navigation[role];

  return (
    <aside className="workspace-sidebar">
      <Link href="/dashboard" className="workspace-brand" aria-label="EOI workspace home">
        <span className="workspace-brand-mark">E</span>
        <span className="workspace-brand-copy">
          <strong>Estate<span>OS</span></strong>
          <small>Property operations</small>
        </span>
      </Link>

      <div className="workspace-sidebar-caption">YOUR WORKSPACE</div>
      <nav className="workspace-navigation" aria-label="Main navigation">
        {groups.map((group) => (
          <div className="workspace-nav-group" key={group.label}>
            <p className="workspace-nav-heading">{group.label}</p>
            {group.items.map((item) => {
              const active = pathname === item.href ||
                (item.href !== "/admin" && item.href !== "/sales" && item.href !== "/finance" && pathname.startsWith(item.href + "/"));
              return (
                <Link key={item.href} href={item.href} className={`workspace-nav-link${active ? " is-active" : ""}`} aria-current={active ? "page" : undefined}>
                  <span className="workspace-nav-mark" aria-hidden="true">{item.mark}</span>
                  <span>{item.label}</span>
                  {active && <span className="workspace-nav-indicator" />}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="workspace-sidebar-bottom">
        <div className="workspace-user-avatar">{fullName.trim().slice(0, 1).toUpperCase()}</div>
        <div className="workspace-user-copy">
          <strong>{fullName}</strong>
          <span>{roleLabels[role]}</span>
        </div>
      </div>
    </aside>
  );
}
