"use client";

import { useState } from "react";

type UnitTypeOption = {
  id: string;
  name: string;
  amountPaise: string;
};

export default function UnitTypePriceSelector({
  unitTypes,
}: {
  unitTypes: UnitTypeOption[];
}) {
  const [selectedId, setSelectedId] = useState("");

  const selected = unitTypes.find((item) => item.id === selectedId);

  const amount = selected
    ? new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2,
      }).format(Number(selected.amountPaise) / 100)
    : "Select a unit type to view its EOI amount";

  return (
    <div className="field">
      <label htmlFor="unitTypeId" className="field-label">
        Preferred unit type
      </label>

      <select
        id="unitTypeId"
        name="unitTypeId"
        form="eoi-submit"
        value={selectedId}
        onChange={(event) => setSelectedId(event.target.value)}
        required
      >
        <option value="">Select unit type</option>
        {unitTypes.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>

      <div className="mt-2">
        <p className="portal-summary-label">EOI amount</p>
        <p className="portal-amount mt-1" aria-live="polite">
          {amount}
        </p>
      </div>

      {unitTypes.length === 0 && (
        <p role="alert" className="alert alert-danger">
          No unit types currently have an active EOI price.
          Please contact the sales team.
        </p>
      )}
    </div>
  );
}
