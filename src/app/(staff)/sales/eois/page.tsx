
import Link from "next/link";
import { connection } from "next/server";
import { redirect, notFound } from "next/navigation";

import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { prisma } from "../../../../lib/prisma";

export const instant = false;

export default async function MyEoisPage() {
  await connection();

  const staff = await getCurrentStaff();

  if (!staff) redirect("/login");

  if (!can(staff.role, "eoi:read:own")) {
    notFound();
  }

  const eois = await prisma.eOI.findMany({
    where: {
      createdById: staff.id,
    },
    orderBy: {
      createdAt: "desc",
    },
    select: {
      id: true,
      eoiNumber: true,
      status: true,
      amount: true,
      createdAt: true,
      customer: {
        select: {
          fullName: true,
          mobileNumber: true,
        },
      },
      project: {
        select: {
          name: true,
          code: true,
        },
      },
      payment: {
        select: {
          status: true,
        },
      },
    },
  });

  return (
    <main className="sales-dashboard">
      <Link href="/sales" className="finance-back-link">
        ← Sales Dashboard
      </Link>

      <p className="sales-eyebrow">SALES WORKSPACE</p>
      <h1>My EOIs</h1>
      <p className="sales-subtitle">
        View the EOIs you have created and track their progress.
      </p>

      <div className="manager-list">
        {eois.map((eoi) => (
          <article className="manager-list-card" key={eoi.id}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="font-semibold">{eoi.eoiNumber}</h2>
                <p className="mt-2">
                  <strong>Customer:</strong> {eoi.customer.fullName}
                </p>
                <p>
                  <strong>Mobile:</strong> {eoi.customer.mobileNumber}
                </p>
                <p>
                  <strong>Project:</strong> {eoi.project.code} —{" "}
                  {eoi.project.name}
                </p>
              </div>

              <div>
                <p>
                  <strong>EOI status:</strong> {eoi.status}
                </p>
                <p>
                  <strong>Payment:</strong>{" "}
                  {eoi.payment?.status ?? "Not recorded"}
                </p>
                <p>
                  <strong>Amount:</strong>{" "}
                  {eoi.amount == null
                    ? "—"
                    : `₹${eoi.amount.toString()}`}
                </p>
                <p>
                  <strong>Created:</strong>{" "}
                  {eoi.createdAt.toLocaleDateString("en-IN")}
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-4">
              <Link
                href={`/sales/eois/${eoi.id}`}
                className="sales-workflow-link"
              >
                View EOI →
              </Link>

              {eoi.status === "PAYMENT_REALIZED" && (
                <Link
                  href={`/sales/eois/${eoi.id}/flats`}
                  className="sales-workflow-link"
                >
                  Select flats →
                </Link>
              )}
            </div>
          </article>
        ))}

        {eois.length === 0 && (
          <p className="rounded-xl border p-6">
            You haven’t created any EOIs yet. Create an EOI from a customer
            enquiry, and it will appear here.
          </p>
        )}
      </div>
    </main>
  );
}
