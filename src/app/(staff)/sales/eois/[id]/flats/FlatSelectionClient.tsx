
"use client";

import { useState, useTransition } from "react";
import { saveFlatSelection } from "./actions";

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

export default function FlatSelectionClient({
  eoiId,
  eoiNumber,
  customerName,
  projectName,
  towers,
  flats,
  selectedUnitIds,
}: Props) {
  const [selected, setSelected] = useState<string[]>(selectedUnitIds);
  const [tower, setTower] = useState("all");
  const [floor, setFloor] = useState("all");
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();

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
    });
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 md:p-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm text-gray-500">
            Sales / EOIs / {eoiNumber}
          </p>
          <h1 className="mt-2 text-2xl font-bold">Flat selection</h1>
          <p className="mt-1 text-sm text-gray-600">
            Select flats for this EOI. Selection is not allotment.
          </p>
        </div>

        <div className="rounded-xl border p-4">
          <p className="text-sm text-gray-500">Selected flats</p>
          <p className="text-2xl font-bold">{selected.length}</p>
        </div>
      </header>

      <section className="grid gap-4 rounded-xl border p-5 sm:grid-cols-3">
        <div>
          <p className="text-sm text-gray-500">EOI number</p>
          <p className="font-semibold">{eoiNumber}</p>
        </div>
        <div>
          <p className="text-sm text-gray-500">Customer</p>
          <p className="font-semibold">{customerName}</p>
        </div>
        <div>
          <p className="text-sm text-gray-500">Project</p>
          <p className="font-semibold">{projectName}</p>
        </div>
      </section>

      <section className="space-y-4 rounded-xl border p-5">
        <h2 className="font-semibold">Find available flats</h2>

        <div className="grid gap-3 sm:grid-cols-3">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search flat or type"
            className="rounded-lg border px-3 py-2"
          />

          <select
            value={tower}
            onChange={(event) => setTower(event.target.value)}
            className="rounded-lg border px-3 py-2"
          >
            <option value="all">All towers</option>
            {towers.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>

          <select
            value={floor}
            onChange={(event) => setFloor(event.target.value)}
            className="rounded-lg border px-3 py-2"
          >
            <option value="all">All floors</option>
            {floors.map((item) => (
              <option key={item} value={item}>
                Floor {item}
              </option>
            ))}
          </select>
        </div>

        {visibleFlats.length === 0 ? (
          <p className="rounded-lg border border-dashed p-8 text-center text-gray-500">
            No flats match your filters.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleFlats.map((flat) => {
              const isSelected = selected.includes(flat.id);

              return (
                <button
                  type="button"
                  key={flat.id}
                  disabled={!flat.canSelect}
                  onClick={() => toggleFlat(flat)}
                  className={`rounded-xl border p-4 text-left transition ${
                    isSelected
                      ? "border-blue-600 bg-blue-50 ring-1 ring-blue-600"
                      : flat.canSelect
                        ? "hover:border-gray-400"
                        : "cursor-not-allowed bg-gray-50 opacity-60"
                  }`}
                >
                  <div className="flex justify-between gap-3">
                    <div>
                      <p className="font-semibold">{flat.code}</p>
                      <p className="text-sm text-gray-500">
                        {flat.towerName}
                      </p>
                    </div>
                    <span className="text-xs font-medium">
                      {isSelected
                        ? "Selected"
                        : flat.canSelect
                          ? "Available"
                          : "Unavailable"}
                    </span>
                  </div>

                  <div className="mt-4 space-y-1 text-sm text-gray-600">
                    <p>Type: {flat.type}</p>
                    <p>Floor: {flat.floor ?? "—"}</p>
                    <p>
                      Area: {flat.areaSqFt
                        ? `${flat.areaSqFt} sq ft`
                        : "—"}
                    </p>
                  </div>

                  {!flat.canSelect && flat.reason && (
                    <p className="mt-3 text-xs text-red-700">
                      {flat.reason}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-4 rounded-xl border p-5">
        <div>
          <p className="font-semibold">
            {selected.length} flat(s) selected
          </p>
          <p className="mt-1 text-sm text-gray-500">
            Saving a selection does not hold or allot a flat.
          </p>
          {message && (
            <p role="status" className="mt-2 text-sm">
              {message}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={isPending}
          className="rounded-lg bg-blue-600 px-5 py-3 font-medium text-white disabled:opacity-50"
        >
          {isPending ? "Saving..." : "Save selection"}
        </button>
      </footer>
    </main>
  );
}
