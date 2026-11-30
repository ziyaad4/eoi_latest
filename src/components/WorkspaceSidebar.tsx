"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { StaffRole } from "../generated/prisma/client";
import Icon, { type IconName } from "./Icon";

type SubItem = { label: string; href: string };
type Item = { label: string; href: string; icon: IconName; subItems?: SubItem[] };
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
      {
        label: "Projects & towers",
        href: "/admin/projects",
        icon: "building",
        subItems: [
          { label: "Add property", href: "/admin/projects#add-property-section" },
          { label: "Add tower", href: "/admin/projects#add-tower-section" },
          { label: "Add unit", href: "/admin/projects#add-unit-section" },
          { label: "Existing properties", href: "/admin/projects#existing-properties-section" },
          { label: "Existing towers", href: "/admin/projects#existing-towers-section" },
          { label: "Edit inventory units", href: "/admin/projects#existing-units-section" },
        ],
      },
      { label: "Inventory", href: "/admin/inventory", icon: "grid" },
      { label: "Business settings", href: "/admin/settings", icon: "settings" },
      {
        label: "Allotment configuration",
        href: "/admin/allotment",
        icon: "settings",
        subItems: [
          { label: "Phase & thresholds", href: "/admin/allotment#allotment-phase-section" },
          { label: "Customer booking terms", href: "/admin/allotment#booking-terms-section" },
          { label: "Project staff access", href: "/admin/allotment#project-staff-access-section" },
          { label: "Cost sheet & charges", href: "/admin/allotment#cost-sheet-section" },
          { label: "Discounts & payment plans", href: "/admin/allotment#discount-options-section" },
          { label: "Promo codes", href: "/admin/allotment#promo-codes-section" },
        ],
      },
      { label: "Allotment scheduling", href: "/allotment/schedule", icon: "clock" },
      { label: "Allotment-day operations", href: "/allotment/operations", icon: "check" },
      { label: "KYC manual review", href: "/admin/allotment/kyc", icon: "check" },
      { label: "Customer tagging", href: "/gre/tagging", icon: "plus" },
    ]},
    { label: "People", items: [
      { label: "Staff & access", href: "/admin/staff", icon: "users" },
      { label: "Access control", href: "/admin/access", icon: "settings" },
    ] },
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
      { label: "Live inventory", href: "/allotment/inventory", icon: "grid" },
      { label: "Allotment scheduling", href: "/allotment/schedule", icon: "clock" },
      { label: "Allotment-day operations", href: "/allotment/operations", icon: "check" },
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
    { label: "Allotment", items: [{ label: "EOI allotment selection", href: "/allotment/eoi-selection", icon: "building" }, { label: "Live inventory", href: "/allotment/inventory", icon: "grid" }, { label: "Allotment-day operations", href: "/allotment/operations", icon: "check" }] },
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
    { label: "Allotment", items: [{ label: "Live inventory", href: "/allotment/inventory", icon: "grid" }] },
    { label: "Approvals", items: [{ label: "Allotment approvals", href: "/approvals", icon: "check" }, { label: "KYC manual review", href: "/admin/allotment/kyc", icon: "check" }] },
  ],
};

export default function WorkspaceSidebar({ roles, fullName }: { roles: StaffRole[]; fullName: string }) {
  const pathname = usePathname();
  const [openMenuHref, setOpenMenuHref] = useState<string | null>(
    pathname === "/admin/projects" || pathname === "/admin/allotment" ? pathname : null,
  );
  const [activeHash, setActiveHash] = useState("");
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  function scrollToSection(hash: string) {
    const target = document.getElementById(hash.slice(1));
    if (!target) return;
    const headerHeight =
      document.querySelector<HTMLElement>(".staff-header")?.offsetHeight ?? 68;
    const top =
      target.getBoundingClientRect().top + window.scrollY - headerHeight - 20;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }

  useEffect(() => {
    if (pathname === "/admin/projects" || pathname === "/admin/allotment") {
      setOpenMenuHref(pathname);
      if (typeof window !== "undefined") {
        const hash = window.location.hash;
        setActiveHash(hash);
        if (hash) {
          const timer = window.setTimeout(() => scrollToSection(hash), 80);
          return () => window.clearTimeout(timer);
        }
      }
    } else {
      setOpenMenuHref(null);
      setActiveHash("");
    }
  }, [pathname]);

  useEffect(() => {
    function onHashChange() {
      const hash = window.location.hash;
      setActiveHash(hash);
      if (hash) scrollToSection(hash);
    }
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const mergedGroups = new Map<string, Item[]>();
  for (const assignedRole of roles) {
    for (const group of navigation[assignedRole]) {
      const current = mergedGroups.get(group.label) ?? [];
      for (const item of group.items) {
        if (
          item.label === "Overview" &&
          current.some((existing) => existing.label === "Overview")
        ) {
          continue;
        }

        if (!current.some((existing) => existing.href === item.href)) {
          current.push(item);
        }
      }
      mergedGroups.set(group.label, current);
    }
  }
  const groups: Group[] = [...mergedGroups.entries()].map(([label, items]) => ({ label, items }));

  function handleSubSectionJump(e: React.MouseEvent<HTMLAnchorElement>, href: string) {
    const hashIndex = href.indexOf("#");
    if (hashIndex === -1) return;
    const targetPath = href.slice(0, hashIndex);
    const hash = href.slice(hashIndex);
    if (pathname === targetPath) {
      e.preventDefault();
      window.history.replaceState(null, "", href);
      setActiveHash(hash);
      scrollToSection(hash);
    }
  }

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
              const hasSubItems = Boolean(item.subItems?.length);
              const isExpanded = hasSubItems && openMenuHref === item.href;

              return (
                <div key={item.href} className="workspace-nav-item-wrapper">
                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <Link
                      href={item.href}
                      onClick={() => {
                        if (hasSubItems) {
                          setOpenMenuHref((prev) =>
                            pathname === item.href ? (prev === item.href ? null : item.href) : item.href,
                          );
                        }
                      }}
                      className={`workspace-nav-link${active ? " is-active" : ""}`}
                      style={{ flex: 1 }}
                      aria-current={active ? "page" : undefined}
                      aria-expanded={hasSubItems ? isExpanded : undefined}
                    >
                      <span className="workspace-nav-mark" aria-hidden="true"><Icon name={item.icon} /></span>
                      <span>{item.label}</span>
                      {hasSubItems && (
                        <span
                          aria-hidden="true"
                          style={{
                            marginLeft: "auto",
                            fontSize: 11,
                            opacity: 0.75,
                            transform: isExpanded ? "rotate(90deg)" : "rotate(0deg)",
                            transition: "transform 0.15s ease",
                          }}
                        >
                          ▸
                        </span>
                      )}
                      {active && <span className="workspace-nav-indicator" aria-hidden="true" />}
                    </Link>
                  </div>

                  {isExpanded && item.subItems && (
                    <div
                      className="workspace-nav-sublist"
                      style={{
                        display: "grid",
                        gap: 2,
                        marginTop: 4,
                        marginLeft: 22,
                        paddingLeft: 12,
                        borderLeft: "1px solid var(--border)",
                      }}
                    >
                      {item.subItems.map((sub) => {
                        const hashIndex = sub.href.indexOf("#");
                        const subPath = hashIndex === -1 ? sub.href : sub.href.slice(0, hashIndex);
                        const subHash = hashIndex === -1 ? "" : sub.href.slice(hashIndex);
                        const isSubActive = pathname === subPath && activeHash === subHash;
                        return (
                          <Link
                            key={sub.href}
                            href={sub.href}
                            onClick={(e) => handleSubSectionJump(e, sub.href)}
                            className={`workspace-nav-sublink${isSubActive ? " is-sub-active" : ""}`}
                            style={{
                              display: "block",
                              padding: "6px 10px",
                              borderRadius: 8,
                              fontSize: "0.8125rem",
                              fontWeight: isSubActive ? 600 : 500,
                              color: isSubActive ? "var(--primary)" : "var(--sidebar-muted)",
                              background: isSubActive ? "var(--primary-soft)" : "transparent",
                              textDecoration: "none",
                            }}
                          >
                            {sub.label}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="workspace-sidebar-bottom">
        <div className="workspace-user-avatar" aria-hidden="true">{fullName.trim().slice(0, 1).toUpperCase()}</div>
        <div className="workspace-user-copy">
          <strong>{fullName}</strong>
          <span>{roles.map((assignedRole) => roleLabels[assignedRole]).join(" · ")}</span>
        </div>
      </div>

      <button
        type="button"
        className="workspace-mobile-menu-btn"
        onClick={() => setMobileDrawerOpen(true)}
        aria-label="Open full navigation menu"
        aria-expanded={mobileDrawerOpen}
      >
        <span className="workspace-nav-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </span>
        <span>Menu</span>
      </button>

      {mobileDrawerOpen && (
        <div
          className="workspace-mobile-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileDrawerOpen(false);
          }}
        >
          <div className="workspace-mobile-drawer">
            <div className="workspace-mobile-drawer-head">
              <Link
                href="/dashboard"
                className="workspace-mobile-drawer-brand"
                onClick={() => setMobileDrawerOpen(false)}
              >
                <span className="workspace-brand-mark" aria-hidden="true">A</span>
                <span className="workspace-brand-copy">
                  <strong>Arvind <span>SmartSpaces</span></strong>
                  <small>Property operations</small>
                </span>
              </Link>
              <button
                type="button"
                className="workspace-mobile-drawer-close"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close navigation menu"
              >
                ✕
              </button>
            </div>

            <nav className="workspace-mobile-drawer-nav" aria-label="Mobile full navigation">
              {groups.map((group) => (
                <div className="workspace-mobile-drawer-group" key={group.label}>
                  <p className="workspace-mobile-drawer-heading">{group.label}</p>
                  {group.items.map((item) => {
                    const active = pathname === item.href ||
                      (item.href !== "/admin" && item.href !== "/sales" && item.href !== "/finance" && pathname.startsWith(item.href + "/"));
                    const hasSubItems = Boolean(item.subItems?.length);
                    return (
                      <div key={item.href} className="workspace-mobile-drawer-item">
                        <Link
                          href={item.href}
                          onClick={() => setMobileDrawerOpen(false)}
                          className={`workspace-mobile-drawer-link${active ? " is-active" : ""}`}
                          aria-current={active ? "page" : undefined}
                        >
                          <span className="workspace-nav-mark" aria-hidden="true"><Icon name={item.icon} /></span>
                          <span>{item.label}</span>
                        </Link>
                        {hasSubItems && item.subItems && (
                          <div className="workspace-mobile-drawer-sublist">
                            {item.subItems.map((sub) => {
                              const hashIndex = sub.href.indexOf("#");
                              const subPath = hashIndex === -1 ? sub.href : sub.href.slice(0, hashIndex);
                              const subHash = hashIndex === -1 ? "" : sub.href.slice(hashIndex);
                              const isSubActive = pathname === subPath && activeHash === subHash;
                              return (
                                <Link
                                  key={sub.href}
                                  href={sub.href}
                                  onClick={(e) => {
                                    handleSubSectionJump(e, sub.href);
                                    setMobileDrawerOpen(false);
                                  }}
                                  className={`workspace-mobile-drawer-sublink${isSubActive ? " is-sub-active" : ""}`}
                                >
                                  {sub.label}
                                </Link>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </nav>

            <div className="workspace-mobile-drawer-footer">
              <div className="workspace-user-avatar" aria-hidden="true">{fullName.trim().slice(0, 1).toUpperCase()}</div>
              <div className="workspace-user-copy">
                <strong>{fullName}</strong>
                <span>{roles.map((assignedRole) => roleLabels[assignedRole]).join(" · ")}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
