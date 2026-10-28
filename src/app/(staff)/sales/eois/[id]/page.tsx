
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { getCurrentStaff } from "@/src/lib/current-staff";
import { can } from "@/src/lib/permissions";
import { prisma } from "@/src/lib/prisma";

export const instant = false;

export default async function EoiDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();

  const { id } = await params;
  const staff = await getCurrentStaff();

  if (!staff) redirect("/login");

  if (!can(staff.role, "eoi:read:own") &&
      !can(staff.role, "eoi:read:team")) {
    notFound();
  }

  const eoi = await prisma.eOI.findUnique({
    where: { id },
    select: {
      id: true,
      eoiNumber: true,
      status: true,
      amount: true,
      createdAt: true,
      customer: {
        select: { fullName: true, mobileNumber: true, email: true },
      },
      project: {
        select: { name: true, code: true },
      },
      createdById: true,
      payment: {
        select: { status: true },
      },
    },
  });

  if (!eoi) notFound();

  // Enforce own-EOI access for staff without team access.
  if (
    !can(staff.role, "eoi:read:team") &&
    eoi.createdById !== staff.id
  ) {
    notFound();
  }

 const paymentRealised = eoi.status === "PAYMENT_REALIZED";

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 md:p-8">
      <Link
        href="/sales"
        className="text-sm text-gray-600 hover:underline"
      >
        ← Sales dashboard
      </Link>

      <header>
        <p className="text-sm text-gray-500">EOI DETAILS</p>
        <h1 className="mt-2 text-2xl font-bold">{eoi.eoiNumber}</h1>
        <p className="mt-1 text-gray-600">
          {eoi.project.code} — {eoi.project.name}
        </p>
      </header>

      <section className="grid gap-4 rounded-xl border p-5 sm:grid-cols-2">
        <div>
          <p className="text-sm text-gray-500">Customer</p>
          <p className="font-semibold">{eoi.customer.fullName}</p>
          <p className="text-sm text-gray-600">
            {eoi.customer.mobileNumber}
          </p>
          {eoi.customer.email && (
            <p className="text-sm text-gray-600">{eoi.customer.email}</p>
          )}
        </div>

        <div>
          <p className="text-sm text-gray-500">EOI status</p>
          <p className="font-semibold">
            {eoi.status.replaceAll("_", " ")}
          </p>
          <p className="mt-2 text-sm text-gray-500">Payment status</p>
          <p>{eoi.payment?.status ?? "Not recorded"}</p>
        </div>

        <div>
          <p className="text-sm text-gray-500">EOI amount</p>
          <p className="font-semibold">
            ₹{eoi.amount?.toString() ?? "0.00"}
          </p>
        </div>

        <div>
          <p className="text-sm text-gray-500">Created</p>
          <p>{eoi.createdAt.toLocaleDateString("en-IN")}</p>
        </div>
      </section>

      <section className="rounded-xl border p-5">
        <h2 className="font-semibold">Next step</h2>
        <p className="mt-2 text-sm text-gray-600">
          Flat selection should only proceed when your payment and EOI
          workflow rules permit it.
        </p>

        <div className="mt-5">
  {paymentRealised ? (
    <Link
      href={`/sales/eois/${eoi.id}/flats`}
      className="inline-flex items-center rounded-lg bg-blue-600 px-5 py-3 font-semibold text-white transition hover:bg-blue-700"
    >
      Select Flats →
    </Link>
  ) : (
    <>
      <button
        type="button"
        disabled
        className="inline-flex cursor-not-allowed items-center rounded-lg bg-gray-300 px-5 py-3 font-semibold text-gray-600"
      >
        Select Flats →
      </button>
      <p className="mt-3 text-sm text-gray-500">
        Flat selection becomes available after payment is realised.
      </p>
    </>
  )}
</div>
      </section>
    </main>
  );
}
