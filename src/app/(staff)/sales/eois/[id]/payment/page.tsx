import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { EOIStatus, PaymentStatus } from "../../../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../../../lib/current-staff";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { prisma } from "../../../../../../lib/prisma";
import StatusChip from "../../../../../../components/StatusChip";
import { generatePaymentLink, recordOfflinePayment } from "../../../payments/actions";

export const instant = false;

export default async function EoiPaymentChoicePage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  const { id } = await params;
  const eoi = await prisma.eOI.findUnique({
    where: { id },
    select: {
      id: true, projectId: true, eoiNumber: true, createdById: true, status: true, amount: true,
      customer: { select: { fullName: true, mobileNumber: true } },
      project: { select: { name: true, code: true } },
      payment: { select: { status: true, paymentLink: true, instrumentType: true } },
    },
  });
  if (!eoi) notFound();
  const [canReadTeam, canReadOwn, canRecordPayment] = await Promise.all([
    hasEffectivePermission({
      staffId: staff.id,
      permission: "eoi:read:team",
      projectId: eoi.projectId,
    }),
    hasEffectivePermission({
      staffId: staff.id,
      permission: "eoi:read:own",
      projectId: eoi.projectId,
    }),
    hasEffectivePermission({
      staffId: staff.id,
      permission: "payment:record",
      projectId: eoi.projectId,
    }),
  ]);
  if (!canReadTeam && !(canReadOwn && eoi.createdById === staff.id)) notFound();
  if (!canRecordPayment) notFound();

  const payableStatuses = new Set<EOIStatus>([EOIStatus.DRAFT, EOIStatus.SUBMITTED, EOIStatus.PAYMENT_PENDING]);
  const payable = payableStatuses.has(eoi.status);
  const paymentAlreadyStarted = Boolean(eoi.payment?.instrumentType || eoi.payment?.status === PaymentStatus.PAID);

  return (
    <main className="mx-auto max-w-4xl p-6">
      <Link href={`/sales/eois/${eoi.id}`} className="text-sm text-blue-700 hover:underline">← EOI details</Link>
      <header className="mt-6">
        <p className="text-sm font-medium tracking-wide text-gray-500">SALES WORKSPACE / PAYMENT COLLECTION</p>
        <h1 className="mt-2 text-3xl font-semibold">Choose payment method</h1>
        <p className="mt-2 text-gray-600">{eoi.eoiNumber} · {eoi.project.code} — {eoi.project.name}</p>
      </header>
      <section className="mt-6 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap justify-between gap-4">
          <div><p className="text-sm text-gray-500">Customer</p><p className="font-semibold">{eoi.customer.fullName}</p><p className="text-sm text-gray-600">{eoi.customer.mobileNumber}</p></div>
          <div><p className="text-sm text-gray-500">EOI amount</p><p className="text-2xl font-semibold">₹{eoi.amount ? Number(eoi.amount).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—"}</p></div>
          <StatusChip status={eoi.status} />
        </div>
      </section>
      {!payable || paymentAlreadyStarted ? (
        <section className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-5">
          <p className="font-medium">Payment actions are not available for this EOI.</p>
          <p className="mt-1 text-sm">A payment instrument may already be recorded, payment may be complete, or the EOI may no longer be payable.</p>
          <Link href="/sales/payments" className="mt-4 inline-flex text-sm font-medium text-blue-700 underline">Open payment workspace</Link>
        </section>
      ) : (
        <div className="mt-6 grid gap-5 md:grid-cols-2">
          <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="text-xl font-semibold">Cheque / Demand Draft</h2>
            <p className="mt-2 text-sm text-gray-600">Enter the instrument details collected by Sales. Finance will verify and confirm the receipt.</p>
            <form action={recordOfflinePayment} className="mt-5 space-y-3">
              <input type="hidden" name="eoiId" value={eoi.id} />
              <label className="block text-sm font-medium">Instrument type<select name="instrumentType" defaultValue="CHEQUE" className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2"><option value="CHEQUE">Cheque</option><option value="DEMAND_DRAFT">Demand draft</option></select></label>
              <label className="block text-sm font-medium">Instrument number<input name="instrumentNumber" maxLength={100} required className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2" /></label>
              <label className="block text-sm font-medium">Bank<input name="instrumentBank" maxLength={191} required className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2" /></label>
              <label className="block text-sm font-medium">Instrument date<input name="instrumentDate" type="date" required className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2" /></label>
              <button type="submit" className="w-full rounded-lg border border-blue-700 px-4 py-2.5 font-medium text-blue-700 hover:bg-blue-50">Save instrument details</button>
            </form>
            <p className="mt-3 text-xs text-gray-500">This does not mark the payment as received. Finance confirmation is still required.</p>
          </section>
          <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="text-xl font-semibold">Online payment</h2>
            <p className="mt-2 text-sm text-gray-600">Generate a secure payment link and share it with the customer. They can complete payment on their own phone.</p>
            <form action={generatePaymentLink} className="mt-5">
              <input type="hidden" name="eoiId" value={eoi.id} />
              <button type="submit" className="w-full rounded-lg bg-blue-700 px-4 py-2.5 font-medium text-white hover:bg-blue-800">Generate payment link</button>
            </form>
            <p className="mt-3 text-xs text-gray-500">Payment is confirmed only after the payment gateway verification succeeds.</p>
          </section>
        </div>
      )}
      <p className="mt-6 text-sm text-gray-500">Track both payment methods from the central <Link href="/sales/payments" className="font-medium text-blue-700 underline">Payments workspace</Link>.</p>
    </main>
  );
}
