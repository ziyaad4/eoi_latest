"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveFlatSelection } from "./actions";
import styles from "./FlatSelectionClient.module.css";

type Flat = {
  id: string;
  code: string;
  floor: number | null;
  type: string;
  areaSqFt: string | null;
  towerId: string | null;
  towerName: string;
  status: string;
  canSelect: boolean;
  reason: string | null;
};

type Props = {
  eoiId: string;
  eoiNumber: string;
  customerName: string;
  projectName: string;
  towers: { id: string; name: string }[];
  flats: Flat[];
  selectedUnitIds: string[];
};

const statusLabels: Record<string, string> = {
  AVAILABLE: "Available",
  SOLD: "Sold",
  DISCUSSION_HOLD: "Held",
  MANAGEMENT_HOLD: "Management hold",
  SALES_MANAGER_HOLD: "SM hold",
};

const statusClasses: Record<string, string> = {
  AVAILABLE: styles.available,
  SOLD: styles.sold,
  HELD: styles.held,
  DISCUSSION_HOLD: styles.held,
  MANAGEMENT_HOLD: styles.managementHold,
  SALES_MANAGER_HOLD: styles.salesManagerHold,
};

const journeySteps = ["Entry", "Unit", "Cost sheet", "Payment", "KYC and sign", "Closed won"];

export default function FlatSelectionClient({
  eoiId,
  eoiNumber,
  customerName,
  projectName,
  towers,
  flats,
  selectedUnitIds,
}: Props) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>(selectedUnitIds);
  const [tower, setTower] = useState("all");
  const [floor, setFloor] = useState("all");
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    function refreshIfVisible() {
      if (document.visibilityState === "visible" && !isPending) {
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
  }, [isPending, router]);

  const floors = [...new Set(
    flats
      .filter((flat) => flat.floor !== null)
      .map((flat) => flat.floor as number),
  )].sort((a, b) => a - b);

  const visibleFlats = flats.filter((flat) => {
    const matchesTower = tower === "all" || flat.towerId === tower;
    const matchesFloor = floor === "all" || String(flat.floor) === floor;
    const term = search.trim().toLowerCase();
    const matchesSearch =
      !term ||
      flat.code.toLowerCase().includes(term) ||
      flat.type.toLowerCase().includes(term) ||
      flat.towerName.toLowerCase().includes(term);

    return matchesTower && matchesFloor && matchesSearch;
  });

  const towerGroups = towers
    .filter((item) => tower === "all" || item.id === tower)
    .map((item) => ({
      ...item,
      floors: [...new Set(
        visibleFlats
          .filter((flat) => flat.towerId === item.id && flat.floor !== null)
          .map((flat) => flat.floor as number),
      )]
        .sort((a, b) => b - a)
        .map((floorNumber) => ({
          floor: floorNumber,
          flats: visibleFlats.filter(
            (flat) => flat.towerId === item.id && flat.floor === floorNumber,
          ),
        })),
    }))
    .filter((item) => item.floors.length > 0);

  const unassignedFlats = visibleFlats.filter(
    (flat) => !flat.towerId || flat.floor === null,
  );

  function toggleFlat(flat: Flat) {
    if (!flat.canSelect) return;

    setSelected((current) =>
      current.includes(flat.id)
        ? current.filter((id) => id !== flat.id)
        : [...current, flat.id],
    );
  }

  function handleSave() {
    setMessage("");

    startTransition(async () => {
      const result = await saveFlatSelection(eoiId, selected);
      setMessage(result.message);
      if (result.success && result.redirectTo) {
        router.push(result.redirectTo);
      }
      router.refresh();
    });
  }

  function renderUnit(flat: Flat) {
    const isSelected = selected.includes(flat.id);
    const displayStatus = flat.status === "AVAILABLE" && !flat.canSelect
      ? "HELD"
      : flat.status;
    const statusLabel = flat.status === "AVAILABLE" && !flat.canSelect
      ? "Held"
      : statusLabels[flat.status] ?? "Unavailable";
    const statusClass = statusClasses[displayStatus] ?? styles.unavailable;

    return (
      <button
        type="button"
        key={flat.id}
        disabled={!flat.canSelect}
        onClick={() => toggleFlat(flat)}
        aria-pressed={isSelected}
        aria-label={`Unit ${flat.code}, ${isSelected ? "Selected" : statusLabel}`}
        className={`${styles.unitTile} ${statusClass} ${isSelected ? styles.selected : ""}`}
      >
        <span className={styles.unitCode}>{flat.code}</span>
        <span className={styles.unitStatus}>
          {isSelected ? "Selected" : statusLabel}
        </span>
        {!flat.canSelect && flat.reason && (
          <span className={styles.unitReason}>{flat.reason}</span>
        )}
      </button>
    );
  }

  return (
    <main className={styles.page}>
      <header className={styles.customerHeader}>
        <div className={styles.customerIdentity}>
          <div className={styles.avatar} aria-hidden="true">
            {customerName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
          </div>
          <div className={styles.customerCopy}>
            <p className={styles.eyebrow}>ALLOTMENT DESK</p>
            <h1>{customerName}</h1>
            <div className={styles.customerMeta}>
              <span>EOI {eoiNumber}</span>
              <span>{projectName}</span>
            </div>
          </div>
        </div>
        <span className={styles.paidChip}>
          <span aria-hidden="true">✓</span>
          EOI paid
        </span>
      </header>

      <nav className={styles.journey} aria-label="Booking progress">
        {journeySteps.map((step, index) => (
          <div
            key={step}
            className={`${styles.journeyStep} ${index === 0 ? styles.complete : ""} ${index === 1 ? styles.current : ""}`}
            aria-current={index === 1 ? "step" : undefined}
          >
            <span className={styles.journeyBar} aria-hidden="true">
              <span />
            </span>
            <span className={styles.journeyLabel}>{step}</span>
          </div>
        ))}
      </nav>

      <div className={styles.workspace}>
        <section className={styles.inventoryPanel} aria-labelledby="inventory-title">
          <div className={styles.panelHeading}>
            <div>
              <p className={styles.eyebrow}>UNIT SELECTION</p>
              <h2 id="inventory-title">Find your customer’s home</h2>
              <p className={styles.panelDescription}>
                Choose an available unit. Saving a selection does not hold or allot it.
              </p>
            </div>
            <div className={styles.selectedCount}>
              <span>Selected</span>
              <strong>{selected.length}</strong>
            </div>
          </div>

          <div className={styles.filters}>
            <label className={styles.searchField}>
              <span className={styles.srOnly}>Search flat or type</span>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="10.8" cy="10.8" r="6.8" />
                <path d="m16 16 4.5 4.5" />
              </svg>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search flat or type"
              />
            </label>
            <label className={styles.selectField}>
              <span className={styles.srOnly}>Tower</span>
              <select value={tower} onChange={(event) => setTower(event.target.value)}>
                <option value="all">All towers</option>
                {towers.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </label>
            <label className={styles.selectField}>
              <span className={styles.srOnly}>Floor</span>
              <select value={floor} onChange={(event) => setFloor(event.target.value)}>
                <option value="all">All floors</option>
                {floors.map((item) => (
                  <option key={item} value={item}>Floor {item}</option>
                ))}
              </select>
            </label>
          </div>

          <div className={styles.legend} aria-label="Unit status legend">
            {[
              ["AVAILABLE", "Available"],
              ["SOLD", "Sold"],
              ["DISCUSSION_HOLD", "Held"],
              ["MANAGEMENT_HOLD", "Management hold"],
              ["SALES_MANAGER_HOLD", "SM hold"],
            ].map(([status, label]) => (
              <span className={styles.legendItem} key={status}>
                <span className={`${styles.legendSwatch} ${statusClasses[status]}`} />
                {label}
              </span>
            ))}
          </div>

          {visibleFlats.length === 0 ? (
            <div className={styles.emptyState}>
              <span className={styles.emptyIcon} aria-hidden="true">
                <svg viewBox="0 0 48 48">
                  <rect x="9" y="8" width="30" height="32" rx="5" />
                  <path d="M17 18h14M17 25h8M17 32h10" />
                </svg>
              </span>
              <strong>No flats match your filters.</strong>
              <span>Try a different tower, floor or search term.</span>
            </div>
          ) : (
            <div className={styles.towerList}>
              {towerGroups.map((group) => (
                <section className={styles.towerGroup} key={group.id}>
                  <div className={styles.towerHeading}>
                    <h3>{group.name}</h3>
                    <span>{group.floors.reduce((sum, row) => sum + row.flats.length, 0)} units</span>
                  </div>
                  <div className={styles.floorPlan}>
                    {group.floors.map((row) => (
                      <div className={styles.floorRow} key={row.floor}>
                        <span className={styles.floorLabel}>F{row.floor}</span>
                        <div className={styles.unitGrid}>
                          {row.flats.map(renderUnit)}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
              {unassignedFlats.length > 0 && (
                <section className={styles.towerGroup}>
                  <div className={styles.towerHeading}>
                    <h3>Other units</h3>
                    <span>{unassignedFlats.length} units</span>
                  </div>
                  <div className={styles.unitGrid}>{unassignedFlats.map(renderUnit)}</div>
                </section>
              )}
            </div>
          )}
        </section>

        <aside className={styles.detailsPanel} aria-label="Selection summary">
          <div className={styles.detailsHeading}>
            <p className={styles.eyebrow}>YOUR SELECTION</p>
            <h2>{selected.length ? "Selected units" : "Unit details"}</h2>
          </div>

          {selected.length > 0 ? (
            <div className={styles.selectedList}>
              {flats.filter((flat) => selected.includes(flat.id)).map((flat) => (
                <article className={styles.selectedUnit} key={flat.id}>
                  <div className={styles.selectedUnitTop}>
                    <div>
                      <span className={styles.unitOverline}>UNIT</span>
                      <h3>{flat.code}</h3>
                    </div>
                    <span className={styles.availableTag}>Available</span>
                  </div>
                  <dl className={styles.unitFacts}>
                    <div><dt>Tower</dt><dd>{flat.towerName}</dd></div>
                    <div><dt>Floor</dt><dd>{flat.floor ?? "—"}</dd></div>
                    <div><dt>Configuration</dt><dd>{flat.type}</dd></div>
                    <div><dt>Area</dt><dd>{flat.areaSqFt ? `${flat.areaSqFt} sq ft` : "—"}</dd></div>
                  </dl>
                </article>
              ))}
            </div>
          ) : (
            <div className={styles.selectionPrompt}>
              <span className={styles.selectionIllustration} aria-hidden="true">⌂</span>
              <strong>Select a unit to see its details</strong>
              <span>Choose any available tile in the inventory.</span>
            </div>
          )}

          <div className={styles.selectionNote}>
            <strong>Selection is not allotment</strong>
            <p>Saving records your preferred unit against this EOI. It does not create a hold or confirm an allotment.</p>
          </div>

          {message && (
            <p role="status" className={styles.statusMessage}>{message}</p>
          )}

          <div className={styles.saveArea}>
            <div>
              <span>Units selected</span>
              <strong>{selected.length}</strong>
            </div>
            <button
              type="button"
              onClick={handleSave}
              disabled={isPending}
              className={styles.saveButton}
            >
              {isPending ? "Saving..." : "Save selection"}
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </aside>
      </div>
    </main>
  );
}
