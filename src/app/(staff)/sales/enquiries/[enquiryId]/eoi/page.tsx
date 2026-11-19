import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { EOIStatus } from "../../../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../../../lib/current-staff";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { prisma } from "../../../../../../lib/prisma";
import SalesEoiForm from "./SalesEoiForm";

export const instant = false;

export default async function SalesEoiPage({ params, searchParams }: {
  params: Promise<{ enquiryId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  const { enquiryId } = await params;
  const query = await searchParams;
  const enquiry = await prisma.enquiry.findUnique({
    where: { id: enquiryId },
    select: {
      id: true, enquiryNumber: true, assignedStaffId: true,
      lastOtpTaggedAt: true, customerSourceType: true, status: true,
      customer: { select: { fullName: true, mobileNumber: true, email: true, mobileVerified: true } },
      project: {
  select: {
    id: true,
    name: true,
    code: true,
    status: true,
    unitTypes: {
      where: {
        active: true,
      },
      select: {
        id: true,
        name: true,
        eoiAmounts: {
          where: {
            status: "ACTIVE",
            amountPaise: { gt: 0n },
          },
          select: {
            id: true,
            amountPaise: true,
            version: true,
            currentForUnitTypeId: true,
          },
          
        },
      },
      orderBy: { name: "asc" },
    },
  },
},
      walkInForm: { select: { status: true } },
      eois: { where: { status: { not: EOIStatus.CANCELLED } }, select: { id: true }, take: 1 },
    },
  });

  if (!enquiry) notFound();
  const [canCreateEoi, canReadTeam, canReadOwn] = await Promise.all([
    hasEffectivePermission({
      staffId: staff.id,
      permission: "eoi:create",
      projectId: enquiry.project.id,
    }),
    hasEffectivePermission({
      staffId: staff.id,
      permission: "enquiry:read:team",
      projectId: enquiry.project.id,
    }),
    hasEffectivePermission({
      staffId: staff.id,
      permission: "enquiry:read:own",
      projectId: enquiry.project.id,
    }),
  ]);
  if (!canCreateEoi ||
      (!canReadTeam && !(canReadOwn && enquiry.assignedStaffId === staff.id))) {
    notFound();
  }


  const configuredUnitTypes = enquiry.project.unitTypes
  .map((unitType) => {
    const price = unitType.eoiAmounts.find(
      (item) => item.currentForUnitTypeId === unitType.id,
    );

    if (!price) return null;

    return {
      id: unitType.id,
      name: unitType.name,
      amountPaise: price.amountPaise.toString(),
      eoiAmountId: price.id,
      pricingVersion: price.version,
    };
  })
  .filter((unitType) => unitType !== null);

  const issues: string[] = [];
  if (enquiry.project.status !== "ACTIVE") issues.push("The project is not active.");
  if (enquiry.status === "CLOSED") issues.push("This enquiry is closed.");
  if (!enquiry.customer.mobileVerified || !enquiry.lastOtpTaggedAt) issues.push("The customer's mobile number has not been OTP-tagged.");
  if (!enquiry.customerSourceType) issues.push("Customer source details must be completed before creating an EOI.");
  if (enquiry.walkInForm?.status !== "COMPLETED") issues.push("Complete the Walk-in Form first.");
if (configuredUnitTypes.length === 0) {issues.push("This project is not accepting EOIs yet. Please contact the Admin.");}
  if (enquiry.eois.length) issues.push("An EOI already exists for this enquiry.");

  const errorMessage = query.error === "invalid-form"
    ? "Check the alternate contact details, preferred unit type, and consent before submitting."
    : query.error === "not-eligible"
      ? "This enquiry is no longer eligible. Refresh the page and check its status."
      : null;

  return (
    <main className="mx-auto max-w-4xl p-6">
      <Link href={`/sales/enquiries/${enquiry.id}`} className="text-sm text-blue-700 hover:underline">← Back to enquiry</Link>
      <header className="mt-6">
        <p className="text-sm font-medium tracking-wide text-gray-500">SALES WORKSPACE / EOI</p>
        <h1 className="mt-2 text-3xl font-semibold">Sales EOI Form</h1>
        <p className="mt-2 text-gray-600">{enquiry.enquiryNumber} · {enquiry.project.code} — {enquiry.project.name}</p>
      </header>
      {errorMessage && <p role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{errorMessage}</p>}
      {issues.length ? (
        <section className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-5">
          <h2 className="font-semibold text-amber-900">This enquiry is not ready for an EOI</h2>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-amber-900">{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>
          {enquiry.walkInForm?.status !== "COMPLETED" && <Link href={`/sales/enquiries/${enquiry.id}/walk-in`} className="mt-4 inline-flex rounded-lg bg-amber-900 px-4 py-2 text-sm font-medium text-white">Complete Walk-in Form</Link>}
        </section>
      ) : (
<SalesEoiForm enquiryId={enquiry.id} customer={enquiry.customer} unitTypes={configuredUnitTypes} />
      )}
    </main>
  );
}
