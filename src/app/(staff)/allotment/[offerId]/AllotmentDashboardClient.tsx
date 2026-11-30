"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { claimUnitAction, requestExtendedHoldAction } from "./actions";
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
  offerNumber: string;
  customerName: string;
  customerMobile: string;
  projectName: string;
  eoiNumber: string | null;
  eoiPaid: boolean;
  workflowStage: string;
  finalAmount: string;
  selectedUnitId: string | null;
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
  const [notice, setNotice] = useState("");
  const [holdExpiry, setHoldExpiry] = useState<string | null>(
    inventory.find((unit) => unit.id === offer.selectedUnitId)?.expiresAt ?? null,
  );
  const [now, setNow] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();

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
      if (document.visibilityState === "visible" && !pending) {
        router.refresh();
      }
    }

    const pollTimer = window.setInterval(refreshIfVisible, 5000);
    window.addEventListener("focus", refreshIfVisible);
    document.addEventListener("visibilitychange", refreshIfVisible);

    return () => {
      window.clearInterval(pollTimer);
      window.removeEventListener("focus", refreshIfVisible);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [offer.inventoryOpen, pending, router]);

  const filtered = useMemo(() => inventory.filter((unit) => {
    if (availableOnly && unit.status !== "AVAILABLE" && unit.holdOfferId !== offer.id) return false;
    const term = search.trim().toLowerCase();
    if (!term) return true;
    return unit.code.toLowerCase().includes(term) ||
      unit.type.toLowerCase().includes(term) ||
      unit.towerName.toLowerCase().includes(term);
  }), [inventory, availableOnly, search, offer.id]);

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
    if (unit.id === selectedUnitId && unit.holdOfferId === offer.id) return;
    setNotice("");
    startTransition(async () => {
      const result = await claimUnitAction(offer.id, unit.id);
      setNotice(result.message);
      if (result.success) {
        setSelectedUnitId(unit.id);
        setHoldExpiry(result.expiresAt ?? null);
      }
      router.refresh();
    });
  }

  function requestExtendedHold() {
    setNotice("");
    startTransition(async () => {
      const result = await requestExtendedHoldAction(offer.id);
      setNotice(result.message);
      if (result.success) router.refresh();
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
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search unit, tower or type" aria-label="Search inventory" />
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
                          return (
                            <button
                              type="button"
                              key={unit.id}
                              className={`${styles.unitTile} ${styles[`unit_${status}`]} ${selected ? styles.selected : ""}`}
                              disabled={!unit.canSelect || !offer.inventoryOpen || pending}
                              onClick={() => selectUnit(unit)}
                              aria-label={`Unit ${unit.code}, ${label}${selected ? ", selected" : ""}`}
                              aria-pressed={selected}
                            >
                              <strong>{unit.code}</strong>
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
                  Request extended hold
                </button>
              )}
              {selectedUnit.holdOfferId === offer.id && (
                <>
                  <Link href={`/allotment/${offer.id}/cost-sheet`} className={styles.primaryButton}>
                    Continue to cost sheet <span aria-hidden="true">→</span>
                  </Link>
                  <Link href={`/allotment/${offer.id}/payment`} className={styles.secondaryButton}>
                    Record offline payment
                  </Link>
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
