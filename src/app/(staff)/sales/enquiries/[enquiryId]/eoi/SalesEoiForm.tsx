
"use client";

import { useState } from "react";
import { submitSalesEoi } from "./actions";

type Props = {
  enquiryId: string;
  customer: { fullName: string; mobileNumber: string; email: string | null };
  unitTypes: {
    id: string;
    name: string;
    amountPaise: string;
    eoiAmountId: string;
    pricingVersion: number;
  }[];
};

export default function SalesEoiForm({ enquiryId, customer, unitTypes }: Props) {
  const [consent, setConsent] = useState(false);
  const [selectedUnitTypeId, setSelectedUnitTypeId] = useState("");

  const selectedUnitType = unitTypes.find(
    (unitType) => unitType.id === selectedUnitTypeId,
  );

  const displayedAmount = selectedUnitType
    ? (Number(selectedUnitType.amountPaise) / 100).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    : null;

  return (
    <form
      action={submitSalesEoi.bind(null, enquiryId)}
      className="mt-6 space-y-6 rounded-xl border border-gray-200 bg-white p-6 shadow-sm"
    >
      <section>
        <h2 className="text-lg font-semibold">Customer information</h2>
        <p className="mt-1 text-sm text-gray-500">
          Registered details are read-only and come from the OTP-tagged enquiry.
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            Full name
            <input
              readOnly
              value={customer.fullName}
              className="mt-1 block w-full rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 font-normal"
            />
          </label>

          <label className="block text-sm font-medium">
            Registered mobile
            <input
              readOnly
              value={customer.mobileNumber}
              className="mt-1 block w-full rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 font-normal"
            />
          </label>

          <label className="block text-sm font-medium sm:col-span-2">
            Email address
            <input
              readOnly
              value={customer.email ?? "Not provided"}
              className="mt-1 block w-full rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 font-normal"
            />
          </label>
        </div>
      </section>

      <hr />

      <section>
        <h2 className="text-lg font-semibold">Additional details</h2>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            Alternative email{" "}
            <span className="font-normal text-gray-500">(optional)</span>
            <input
              name="alternateEmail"
              type="email"
              maxLength={191}
              placeholder="Alternative email"
              className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 font-normal"
            />
          </label>

          <label className="block text-sm font-medium">
            Alternative mobile{" "}
            <span className="font-normal text-gray-500">(optional)</span>
            <input
              name="alternateMobile"
              type="tel"
              maxLength={20}
              placeholder="Alternative mobile"
              className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 font-normal"
            />
          </label>

          <label className="block text-sm font-medium sm:col-span-2">
            Preferred apartment / plot type
            <span className="ml-1 font-normal text-red-600">*</span>

            <select
              name="unitTypeId"
              value={selectedUnitTypeId}
              onChange={(event) => setSelectedUnitTypeId(event.target.value)}
              required
              className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 font-normal"
            >
              <option value="">Select unit type</option>
              {unitTypes.map((unitType) => (
                <option value={unitType.id} key={unitType.id}>
                  {unitType.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="rounded-lg bg-gray-50 p-4">
        <h2 className="text-lg font-semibold">EOI payment amount</h2>
        <p className="mt-1 text-sm text-gray-500">
          The amount is configured for the selected unit type and cannot be
          changed here.
        </p>

        <p className="mt-3 text-2xl font-semibold">
          {displayedAmount ? `₹${displayedAmount}` : "Select a unit type"}
        </p>
      </section>

      <section className="rounded-lg border border-gray-200 p-4">
        <h2 className="font-semibold">Terms and Conditions</h2>
        <p className="mt-1 text-sm text-gray-600">
          Please review the applicable EOI terms with the customer before
          confirming acceptance.
        </p>

        <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm">
          <input
            name="consent"
            type="checkbox"
            value="yes"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
            required
            className="mt-1 h-4 w-4"
          />
          <span>I agree to the Terms and Conditions.</span>
        </label>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-5">
        <p className="max-w-xl text-xs text-gray-500">
          Submitting creates the EOI. You will choose cheque or online payment
          on the next screen.
        </p>

        <button
          type="submit"
          disabled={!consent || !selectedUnitTypeId}
          className="rounded-lg bg-blue-700 px-5 py-2.5 font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Submit EOI
        </button>
      </div>
    </form>
  );
}