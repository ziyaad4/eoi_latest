"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { StaffRole } from "../generated/prisma/client";
import Icon, { type IconName } from "./Icon";

type Item = { label: string; href: string; icon: IconName };
type Group = { label: string; items: Item[] };

const roleLabels: Record<StaffRole, string> = {
  ADMIN: "Administrator",
  SALES_EXECUTIVE: "Sales executive",
  SALES_MANAGER: "Sales manager",
  SITE_HEAD: "Site Head",
  FINANCE: "Finance",
  GRE: "Guest Relationship Executive",
  RSH: "Regional Sales Head",
};

const navigation: Record<StaffRole, Group[]> = {
  ADMIN: [
    { label: "Workspace", items: [{ label: "Overview", href: "/admin", icon: "home" }] },
    { label: "Property operations", items: [
      { label: "Projects & towers", href: "/admin/projects", icon: "building" },
      { label: "Inventory", href: "/admin/inventory", icon: "grid" },
      { label: "Business settings", href: "/admin/settings", icon: "settings" },
      { label: "Allotment configuration", href: "/admin/allotment", icon: "settings" },
      { label: "KYC manual review", href: "/admin/allotment/kyc", icon: "check" },
      { label: "Customer tagging", href: "/gre/tagging", icon: "plus" },
    ]},
    { label: "People", items: [{ label: "Staff & access", href: "/admin/staff", icon: "users" }] },
  ],
    GRE: [
    {
      label: "Workspace",
      items: [
        { label: "Overview", href: "/gre", icon: "home" },
      ],
    },
    {
      label: "Customer management",
      items: [
        { label: "Customer tagging", href: "/gre/tagging", icon: "plus" },
        { label: "My enquiries", href: "/gre/enquiries", icon: "document" },
      ],
    },
  ],
  SALES_EXECUTIVE: [
    { label: "Workspace", items: [{ label: "Overview", href: "/sales", icon: "home" }] },
    { label: "Sales pipeline", items: [
      { label: "My enquiries", href: "/sales/enquiries", icon: "document" },
      { label: "My EOIs", href: "/sales/eois", icon: "document" },
      { label: "Payments", href: "/sales/payments", icon: "rupee" },
      { label: "Approvals", href: "/sales/approvals", icon: "check" },
    ]},
  ],
  SALES_MANAGER: [
    { label: "Workspace", items: [{ label: "Overview", href: "/sales/manager", icon: "home" }] },
    { label: "Team operations", items: [
      { label: "Team members", href: "/sales/manager/team", icon: "users" },
      { label: "Team enquiries", href: "/sales/manager/enquiries", icon: "document" },
      { label: "Team EOIs", href: "/sales/manager/eois", icon: "grid" },
      { label: "Allotment Desk", href: "/allotment", icon: "building" },
      { label: "Approvals queue", href: "/sales/manager/approvals", icon: "check" },
    ]},
    { label: "Sales pipeline", items: [
      { label: "My enquiries", href: "/sales/enquiries", icon: "document" },
      { label: "Payments", href: "/sales/payments", icon: "rupee" },
      { label: "Request approval", href: "/sales/approvals", icon: "arrow-up-right" },
    ]},
  ],
  SITE_HEAD: [
    { label: "Workspace", items: [{ label: "Overview", href: "/allotment/overview", icon: "home" }] },
    { label: "Allotment", items: [{ label: "EOI allotment selection", href: "/allotment/eoi-selection", icon: "building" }] },
    { label: "Approvals", items: [{ label: "Allotment approvals", href: "/approvals", icon: "check" }, { label: "KYC manual review", href: "/admin/allotment/kyc", icon: "check" }] },
  ],
  FINANCE: [
    { label: "Workspace", items: [{ label: "Overview", href: "/finance", icon: "home" }] },
    { label: "Finance operations", items: [
      { label: "Payment review", href: "/finance/payments", icon: "rupee" },
      { label: "Allotment payments", href: "/finance/allotment", icon: "rupee" },
    ] },
  ],
  RSH: [
    { label: "Workspace", items: [{ label: "Overview", href: "/dashboard", icon: "home" }] },
    { label: "Approvals", items: [{ label: "Allotment approvals", href: "/approvals", icon: "check" }, { label: "KYC manual review", href: "/admin/allotment/kyc", icon: "check" }] },
  ],
};

export default function WorkspaceSidebar({ role, fullName }: { role: StaffRole; fullName: string }) {
  const pathname = usePathname();
  const groups = navigation[role];

  return (
    <aside className="workspace-sidebar">
      <Link href="/dashboard" className="workspace-brand" aria-label="Arvind SmartSpaces workspace home">
        <span className="workspace-brand-mark" aria-hidden="true">A</span>
        <span className="workspace-brand-copy">
          <strong>Arvind <span>SmartSpaces</span></strong>
          <small>Property operations</small>
        </span>
      </Link>

      <nav className="workspace-navigation" aria-label="Main navigation">
        {groups.map((group) => (
          <div className="workspace-nav-group" key={group.label} role="group" aria-label={group.label}>
            <p className="workspace-nav-heading" aria-hidden="true">{group.label}</p>
            {group.items.map((item) => {
              const active = pathname === item.href ||
                (item.href !== "/admin" && item.href !== "/sales" && item.href !== "/finance" && pathname.startsWith(item.href + "/"));
              return (
                <Link key={item.href} href={item.href} className={`workspace-nav-link${active ? " is-active" : ""}`} aria-current={active ? "page" : undefined}>
                  <span className="workspace-nav-mark" aria-hidden="true"><Icon name={item.icon} /></span>
                  <span>{item.label}</span>
                  {active && <span className="workspace-nav-indicator" aria-hidden="true" />}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="workspace-sidebar-bottom">
        <div className="workspace-user-avatar" aria-hidden="true">{fullName.trim().slice(0, 1).toUpperCase()}</div>
        <div className="workspace-user-copy">
          <strong>{fullName}</strong>
          <span>{roleLabels[role]}</span>
        </div>
      </div>
    </aside>
  );
}
