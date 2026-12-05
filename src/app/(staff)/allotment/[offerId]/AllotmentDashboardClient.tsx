"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Pusher from "pusher-js";
import { claimUnitAction, releaseUnitAction, requestExtendedHoldAction } from "./actions";
import styles from "./AllotmentDashboard.module.css";

type UnitStatus = "AVAILABLE" | "SOLD" | "HELD" | "MGMT_HOLD" | "SM_HOLD";

type Unit = {
  id: string;
  code: string;
  towerName: string;
  towerId: string | null;
  floor: number | null;
  type: string;
  areaSqFt: string | null;
  facing: string | null;
  price: string | null;
  status: UnitStatus;
  version: number;
  holdId: string | null;
  holdOfferId: string | null;
  holdType: string | null;
  expiresAt: string | null;
  canSelect: boolean;
};

type OfferInfo = {
  id: string;
  projectId: string;
  offerNumber: string;
  customerName: string;
  customerMobile: string;
  projectName: string;
  eoiNumber: string | null;
  eoiPaid: boolean;
  workflowStage: string;
  finalAmount: string;
  selectedUnitId: string | null;
  hasApprovedCostSheet: boolean;
  selfExtendCount: number;
  inventoryOpen: boolean;
  discussionHoldMinutes: number;
  salesManagerHoldMaxMinutes: number;
  closedWonPercentBasisPoints: number;
};

const statusLabels: Record<UnitStatus, string> = {
  AVAILABLE: "Available",
  SOLD: "Sold",
  HELD: "Held",
  MGMT_HOLD: "Management hold",
  SM_HOLD: "SM hold",
};
const steps = ["Entry", "Unit", "Cost sheet", "Payment", "KYC and sign", "Closed won"];
const stageIndex: Record<string, number> = {
  ENTRY: 0,
  UNIT: 1,
  COST_SHEET: 2,
  PAYMENT: 3,
  KYC_AND_SIGN: 4,
  CLOSED_WON: 5,
};

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
}

function money(value: string | null) {
  if (!value) return "Price not configured";
  const amount = Number(value);
  return Number.isFinite(amount)
    ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount)
    : "Price not configured";
}

function countdown(expiresAt: string | null, now: number | null) {
  if (!expiresAt || now === null) return "—";
  const remaining = Math.max(0, new Date(expiresAt).getTime() - now);
  if (remaining <= 0) return "Expired";
  const totalSeconds = Math.floor(remaining / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0
    ? `${hours}h ${String(minutes).padStart(2, "0")}m`
    : `${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
}

export default function AllotmentDashboardClient({
  offer,
  inventory,
}: {
  offer: OfferInfo;
  inventory: Unit[];
}) {
  const router = useRouter();
  const [selectedUnitId, setSelectedUnitId] = useState(offer.selectedUnitId);
  const [availableOnly, setAvailableOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [floorFilter, setFloorFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [facingFilter, setFacingFilter] = useState("");
  const [notice, setNotice] = useState("");
  const [holdExpiry, setHoldExpiry] = useState<string | null>(
    inventory.find((unit) => unit.id === offer.selectedUnitId)?.expiresAt ?? null,
  );
  const [selfExtensionsUsed, setSelfExtensionsUsed] = useState(offer.selfExtendCount);
  const [now, setNow] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();
  const lastLocalMutationAtRef = useRef(0);

  useEffect(() => {
    setSelectedUnitId(offer.selectedUnitId);
    setHoldExpiry(
      inventory.find((unit) => unit.id === offer.selectedUnitId)?.expiresAt ?? null,
    );
    setSelfExtensionsUsed(offer.selfExtendCount);
  }, [offer.selectedUnitId, offer.selfExtendCount, inventory]);

  useEffect(() => {
    const initial = window.setTimeout(() => setNow(Date.now()), 0);
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!offer.inventoryOpen) return;

    function refreshIfVisible() {
      if (document.visibilityState === "visible") {
        router.refresh();
      }
    }

    const pusherKey = process.env.NEXT_PUBLIC_PUSHER_KEY;
    const pusherCluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER;

    let refreshTimer: number | null = null;
    let pusher: Pusher | null = null;
    if (pusherKey && pusherCluster) {
      pusher = new Pusher(pusherKey, { cluster: pusherCluster });
      const channel = pusher.subscribe(`project-${offer.projectId}`);
      channel.bind("inventory-updated", () => {
        if (Date.now() - lastLocalMutationAtRef.current < 1200) return;
        if (refreshTimer !== null) window.clearTimeout(refreshTimer);
        refreshTimer = window.setTimeout(() => {
          refreshTimer = null;
          router.refresh();
        }, 150);
      });
    }

    // Gentle fallback poll (30s when Pusher is active, 5s if not configured)
    const fallbackMs = pusher ? 30_000 : 5_000;
    const pollTimer = window.setInterval(refreshIfVisible, fallbackMs);
    window.addEventListener("focus", refreshIfVisible);
    document.addEventListener("visibilitychange", refreshIfVisible);

    return () => {
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      if (pusher) {
        pusher.unsubscribe(`project-${offer.projectId}`);
        pusher.disconnect();
      }
      window.clearInterval(pollTimer);
      window.removeEventListener("focus", refreshIfVisible);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [offer.inventoryOpen, offer.projectId, router]);

  useEffect(() => {
    const lockUrl = `/api/allotment/${offer.id}/lock`;

    async function renewLock() {
      try {
        const res = await fetch(lockUrl, { method: "POST" });
        if (res.status === 409) {
          router.refresh();
        }
      } catch {
        // Ignore transient network errors; TTL will expire naturally if disconnected.
      }
    }

    function releaseLock() {
      if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
        navigator.sendBeacon(`${lockUrl}?action=release`);
      }
    }

    const heartbeatTimer = window.setInterval(renewLock, 35_000);
    window.addEventListener("pagehide", releaseLock);
    return () => {
      window.clearInterval(heartbeatTimer);
      window.removeEventListener("pagehide", releaseLock);
    };
  }, [offer.id, router]);

  const filterOptions = useMemo(() => {
    const floorNumbers = new Set<number>();
    let hasUnassignedFloor = false;
    const types = new Set<string>();
    const facings = new Set<string>();
    let hasUnassignedFacing = false;

    for (const unit of inventory) {
      if (unit.floor === null) {
        hasUnassignedFloor = true;
      } else {
        floorNumbers.add(unit.floor);
      }
      if (unit.type) types.add(unit.type);
      if (unit.facing) {
        facings.add(unit.facing);
      } else {
        hasUnassignedFacing = true;
      }
    }

    return {
      floors: [...floorNumbers].sort((a, b) => a - b),
      hasUnassignedFloor,
      types: [...types].sort((a, b) => a.localeCompare(b)),
      facings: [...facings].sort((a, b) => a.localeCompare(b)),
      hasUnassignedFacing,
    };
  }, [inventory]);

  const hasActiveFilters = Boolean(
    search.trim() || floorFilter || typeFilter || facingFilter || availableOnly,
  );

  const filtered = useMemo(() => inventory.filter((unit) => {
    if (availableOnly && unit.status !== "AVAILABLE" && unit.holdOfferId !== offer.id) return false;
    if (floorFilter === "UNASSIGNED" && unit.floor !== null) return false;
    if (floorFilter && floorFilter !== "UNASSIGNED" && String(unit.floor) !== floorFilter) return false;
    if (typeFilter && unit.type !== typeFilter) return false;
    if (facingFilter === "UNASSIGNED" && unit.facing) return false;
    if (facingFilter && facingFilter !== "UNASSIGNED" && unit.facing !== facingFilter) return false;
    const term = search.trim().toLowerCase();
    if (!term) return true;
    return unit.code.toLowerCase().includes(term) ||
      unit.type.toLowerCase().includes(term) ||
      unit.towerName.toLowerCase().includes(term) ||
      (unit.facing?.toLowerCase().includes(term) ?? false) ||
      (unit.floor !== null && `floor ${unit.floor}`.includes(term));
  }), [inventory, availableOnly, floorFilter, typeFilter, facingFilter, search, offer.id]);

  const groups = useMemo(() => {
    const grouped = new Map<string, Map<string, Unit[]>>();
    for (const unit of filtered) {
      const tower = unit.towerName;
      const floor = unit.floor === null ? "Floor not assigned" : `Floor ${unit.floor}`;
      if (!grouped.has(tower)) grouped.set(tower, new Map());
      const floors = grouped.get(tower)!;
      if (!floors.has(floor)) floors.set(floor, []);
      floors.get(floor)!.push(unit);
    }
    return [...grouped.entries()].map(([tower, floors]) => ({
      tower,
      floors: [...floors.entries()],
    }));
  }, [filtered]);

  const selectedUnit = inventory.find((unit) => unit.id === selectedUnitId) ?? null;
  const stage = Math.max(0, stageIndex[offer.workflowStage] ?? 0);
  const isDiscussionHold = selectedUnit?.holdOfferId === offer.id &&
    selectedUnit.holdType === "DISCUSSION" && selectedUnit.status === "HELD";

  function selectUnit(unit: Unit) {
    if (!unit.canSelect || !offer.inventoryOpen || pending) return;
    setNotice("");
    if (unit.id === selectedUnitId && unit.holdOfferId === offer.id) {
      startTransition(async () => {
        const result = await releaseUnitAction(offer.id, unit.id);
        setNotice(result.message);
        if (result.success) {
          setSelectedUnitId(null);
          setHoldExpiry(null);
          setSelfExtensionsUsed(0);
        }
        lastLocalMutationAtRef.current = Date.now();
        router.refresh();
      });
      return;
    }
    startTransition(async () => {
      const result = await claimUnitAction(offer.id, unit.id);
      setNotice(result.message);
      if (result.success) {
        setSelectedUnitId(unit.id);
        setHoldExpiry(result.expiresAt ?? null);
        if (unit.id !== offer.selectedUnitId) {
          setSelfExtensionsUsed(0);
        }
      }
      lastLocalMutationAtRef.current = Date.now();
      router.refresh();
    });
  }

  function requestExtendedHold() {
    setNotice("");
    startTransition(async () => {
      const result = await requestExtendedHoldAction(offer.id);
      setNotice(result.message);
      if (result.success && "selfExtended" in result && result.selfExtended && result.expiresAt) {
        setHoldExpiry(result.expiresAt);
        setSelfExtensionsUsed(2 - (result.remainingSelfExtensions ?? 0));
      }
      if (result.success) {
        lastLocalMutationAtRef.current = Date.now();
        router.refresh();
      }
    });
  }

  return (
    <main className={styles.page}>
      <section className={styles.customerHeader} aria-label="Customer and offer details">
        <div className={styles.customerIdentity}>
          <div className={styles.avatar}>{initials(offer.customerName)}</div>
          <div className={styles.customerCopy}>
            <span className={styles.headerEyebrow}>ALLOTMENT DESK</span>
            <h1>{offer.customerName}</h1>
            <div className={styles.headerMeta}>
              <span>Offer {offer.offerNumber}</span>
              {offer.eoiNumber && <span>EOI {offer.eoiNumber}</span>}
              <span>{offer.projectName}</span>
            </div>
          </div>
        </div>
        <div className={styles.headerBadges}>
          {offer.eoiPaid ? <span className={styles.paidChip}>✓ EOI paid</span> : (
            <span className={styles.directChip}>{offer.eoiNumber ? "EOI payment pending" : "Direct allotment"}</span>
          )}
        </div>
      </section>

      <section className={styles.journey} aria-label="Allotment journey">
        {steps.map((step, index) => (
          <div className={`${styles.journeyStep} ${index < stage ? styles.completed : ""} ${index === stage ? styles.current : ""}`} key={step}>
            <span className={styles.journeyBar}><span /></span>
            <span>{step}</span>
          </div>
        ))}
      </section>

      <div className={styles.deskHeading}>
        <div>
          <span className={styles.eyebrow}>UNIT SELECTION</span>
          <h2>Find your customer’s home</h2>
          <p>Choose an available unit. Holding a unit reserves it temporarily for this offer.</p>
        </div>
        <div className={styles.deskOfferMeta}>
          <span>Offer value</span>
          <strong>{money(offer.finalAmount)}</strong>
        </div>
      </div>

      <div className={styles.deskLayout}>
        <section className={styles.inventoryPanel} aria-label="Project inventory">
          <div className={styles.inventoryToolbar}>
            <div>
              <h3>Live inventory</h3>
              <span>{filtered.length} of {inventory.length} units</span>
            </div>
            <label className={styles.availableFilter}>
              <input type="checkbox" checked={availableOnly} onChange={(event) => setAvailableOnly(event.target.checked)} />
              <span>Available only</span>
            </label>
          </div>
          <div className={styles.searchRow}>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search unit, tower, type or facing" aria-label="Search inventory" />
          </div>

          <div className={styles.filterRow} aria-label="Inventory filters">
            <select
              value={floorFilter}
              onChange={(event) => setFloorFilter(event.target.value)}
              aria-label="Filter by floor"
            >
              <option value="">All floors</option>
              {filterOptions.floors.map((floor) => (
                <option key={floor} value={String(floor)}>
                  Floor {floor}
                </option>
              ))}
              {filterOptions.hasUnassignedFloor && (
                <option value="UNASSIGNED">Floor not assigned</option>
              )}
            </select>

            <select
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value)}
              aria-label="Filter by unit type"
            >
              <option value="">All unit types</option>
              {filterOptions.types.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>

            <select
              value={facingFilter}
              onChange={(event) => setFacingFilter(event.target.value)}
              aria-label="Filter by facing"
            >
              <option value="">All facings</option>
              {filterOptions.facings.map((facing) => (
                <option key={facing} value={facing}>
                  {facing}
                </option>
              ))}
              {filterOptions.hasUnassignedFacing && (
                <option value="UNASSIGNED">Facing not set</option>
              )}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                className={styles.clearFiltersButton}
                onClick={() => {
                  setSearch("");
                  setFloorFilter("");
                  setTypeFilter("");
                  setFacingFilter("");
                  setAvailableOnly(false);
                }}
              >
                Clear
              </button>
            )}
          </div>

          <div className={styles.legend} aria-label="Inventory status legend">
            {(["AVAILABLE", "SOLD", "HELD", "MGMT_HOLD", "SM_HOLD"] as UnitStatus[]).map((status) => (
              <span key={status}><i className={styles[`legend_${status}`]} />{statusLabels[status]}</span>
            ))}
          </div>

          {!offer.inventoryOpen && <p className={styles.closedNotice}>Inventory selection is currently closed for this project.</p>}
          {groups.length === 0 ? (
            <div className={styles.emptyState}><span aria-hidden="true">⌂</span><strong>No matching units</strong><p>Try another search or turn off the Available only filter.</p></div>
          ) : (
            <div className={styles.towerGroups}>
              {groups.map((group) => (
                <section className={styles.towerGroup} key={group.tower}>
                  <h4>{group.tower}</h4>
                  {group.floors.map(([floor, units]) => (
                    <div className={styles.floorRow} key={floor}>
                      <span className={styles.floorLabel}>{floor}</span>
                      <div className={styles.unitGrid}>
                        {units.map((unit) => {
                          const selected = unit.id === selectedUnitId;
                          const status = unit.status;
                          const label = statusLabels[status];
                          const meta = [unit.type, unit.facing].filter(Boolean).join(" · ");
                          return (
                            <button
                              type="button"
                              key={unit.id}
                              className={`${styles.unitTile} ${styles[`unit_${status}`]} ${selected ? styles.selected : ""}`}
                              disabled={!unit.canSelect || !offer.inventoryOpen || pending}
                              onClick={() => selectUnit(unit)}
                              aria-label={`Unit ${unit.code}${meta ? `, ${meta}` : ""}, ${label}${selected ? ", selected" : ""}`}
                              aria-pressed={selected}
                            >
                              <strong>{unit.code}</strong>
                              {meta && <span className={styles.unitMeta}>{meta}</span>}
                              <span>{label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </section>
              ))}
            </div>
          )}
        </section>

        <aside className={styles.detailPanel} aria-label="Selected unit details">
          <div className={styles.detailTop}>
            <span className={styles.eyebrow}>SELECTED UNIT</span>
            {selectedUnit ? (
              <>
                <h3>{selectedUnit.code}</h3>
                <span className={`${styles.statusChip} ${styles[`chip_${selectedUnit.status}`]}`}>{statusLabels[selectedUnit.status]}</span>
              </>
            ) : (
              <>
                <h3>No unit selected</h3>
                <p>Choose an available unit from the inventory.</p>
              </>
            )}
          </div>
          {selectedUnit && (
            <>
              <dl className={styles.unitFacts}>
                <div><dt>Tower</dt><dd>{selectedUnit.towerName}</dd></div>
                <div><dt>Floor</dt><dd>{selectedUnit.floor ?? "—"}</dd></div>
                <div><dt>Unit type</dt><dd>{selectedUnit.type}</dd></div>
                <div><dt>Area</dt><dd>{selectedUnit.areaSqFt ? `${selectedUnit.areaSqFt} sq.ft.` : "—"}</dd></div>
                <div><dt>Facing</dt><dd>{selectedUnit.facing ?? "—"}</dd></div>
                <div><dt>Price</dt><dd>{money(selectedUnit.price)}</dd></div>
              </dl>
              {selectedUnit.holdOfferId === offer.id && selectedUnit.expiresAt && (
                <div className={styles.holdCountdown}>
                  <span>HOLD EXPIRES IN</span>
                  <strong>{countdown(holdExpiry ?? selectedUnit.expiresAt, now)}</strong>
                </div>
              )}
              {selectedUnit.status === "AVAILABLE" && (
                <p className={styles.holdHint}>Selecting this unit creates a temporary discussion hold of {offer.discussionHoldMinutes} minutes.</p>
              )}
              {isDiscussionHold && (
                <button type="button" className={styles.secondaryButton} disabled={pending} onClick={requestExtendedHold}>
                  {selfExtensionsUsed < 2
                    ? `Extend hold (+30 min) · ${2 - selfExtensionsUsed} left`
                    : "Request longer hold (approval required)"}
                </button>
              )}
              {selectedUnit.holdOfferId === offer.id && (
                <>
                  <Link href={`/allotment/${offer.id}/cost-sheet`} className={styles.primaryButton}>
                    Continue to cost sheet <span aria-hidden="true">→</span>
                  </Link>
                  {offer.hasApprovedCostSheet && (
                    <Link href={`/allotment/${offer.id}/payment`} className={styles.secondaryButton}>
                      Record offline payment
                    </Link>
                  )}
                </>
              )}
            </>
          )}
          {pending && <p className={styles.pendingNote} role="status">Updating inventory…</p>}
          {notice && <p className={styles.notice} role="status">{notice}</p>}
          <div className={styles.panelFootnote}>
            Inventory and hold availability are verified again on the server when a unit is selected.
          </div>
        </aside>
      </div>
    </main>
  );
}
