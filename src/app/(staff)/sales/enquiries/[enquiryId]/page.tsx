
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentStaff } from "../../../../../lib/current-staff";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { prisma } from "../../../../../lib/prisma";
import CreateEoiButton from "./CreateEoiButton";
import CreateDirectOfferButton from "./CreateDirectOfferButton";
import { hasProjectAccess } from "../../../../../lib/allotment/policy";

export const instant = false;

type PageProps = {
  params: Promise<{ enquiryId: string }>;
};

export default async function EnquiryDetailPage({
  params,
}: PageProps) {
  const staff = await getCurrentStaff();

  if (!staff) {
    redirect("/");
  }

  const { enquiryId } = await params;

  const enquiry = await prisma.enquiry.findUnique({
    where: { id: enquiryId },
    select: {
      id: true,
      assignedStaffId: true,
      enquiryNumber: true,
      source: true,
      status: true,
      notes: true,
      lastOtpTaggedAt: true,
      walkInForm: {
        select: {
          status: true,
        },
      },
      createdAt: true,
      customer: {
        select: {
          fullName: true,
          mobileNumber: true,
          email: true,
          mobileVerified: true,
          residenceType: true,
        },
      },
      project: {
        select: {
          id: true,
          name: true,
          code: true,
          allotmentSettings: {
            select: { phase: true, allotmentEndAt: true, directSwitchAt: true },
          },
        },
      },
      assignedStaff: {
        select: {
          fullName: true,
        },
      },
    },
  });

  if (!enquiry) {
    notFound();
  }

  const [canReadOwn, canReadTeam, canCreateEoi, canManageAllotment, hasProjectAccessForEnquiry] = await Promise.all([
    hasEffectivePermission({
      staffId: staff.id,
      permission: "enquiry:read:own",
      projectId: enquiry.project.id,
    }),
    hasEffectivePermission({
      staffId: staff.id,
      permission: "enquiry:read:team",
      projectId: enquiry.project.id,
    }),
    hasEffectivePermission({
      staffId: staff.id,
      permission: "eoi:create",
      projectId: enquiry.project.id,
    }),
    hasEffectivePermission({
      staffId: staff.id,
      permission: "allotment:manage",
      projectId: enquiry.project.id,
    }),
    hasProjectAccess(staff, enquiry.project.id),
  ]);

  const isOwner = enquiry.assignedStaffId === staff.id;
  if (!canReadTeam && !(canReadOwn && isOwner)) notFound();

  const now = new Date();
  const settings = enquiry.project.allotmentSettings;
  const directMode = !settings || settings.phase === "DIRECT" ||
    Boolean(settings.directSwitchAt && settings.directSwitchAt <= now) ||
    Boolean(settings.allotmentEndAt && settings.allotmentEndAt < now);
  const canCreateDirectOffer = canManageAllotment && hasProjectAccessForEnquiry &&
    directMode && enquiry.customer.mobileVerified && Boolean(enquiry.lastOtpTaggedAt) &&
    enquiry.status !== "CLOSED";

  return (
    <main className="mx-auto max-w-4xl p-6">
      <Link
        href="/sales/enquiries/new"
        className="text-sm text-blue-700 hover:underline"
      >
        ← Create another enquiry
      </Link>

      <div className="mt-6 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-gray-500">Enquiry number</p>
            <h1 className="mt-1 text-2xl font-semibold">
              {enquiry.enquiryNumber}
            </h1>
          </div>

          <span className="rounded-full bg-gray-100 px-3 py-1 text-sm">
            {enquiry.status.replaceAll("_", " ")}
          </span>
        </div>

        <hr className="my-6" />

        <h2 className="text-lg font-semibold">Customer details</h2>
        <dl className="mt-3 grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-gray-500">Full name</dt>
            <dd className="mt-1 font-medium">{enquiry.customer.fullName}</dd>
          </div>
          <div>
            <dt className="text-sm text-gray-500">Mobile number</dt>
            <dd className="mt-1 font-medium">{enquiry.customer.mobileNumber}</dd>
          </div>
          <div>
            <dt className="text-sm text-gray-500">Email</dt>
            <dd className="mt-1 font-medium">{enquiry.customer.email || "Not provided"}</dd>
          </div>
          <div>
            <dt className="text-sm text-gray-500">Mobile verification</dt>
            <dd className="mt-1 font-medium">
              {enquiry.customer.mobileVerified ? "Verified" : "Not verified"}
            </dd>
          </div>
        </dl>

        <hr className="my-6" />

        <h2 className="text-lg font-semibold">Enquiry details</h2>
        <dl className="mt-3 grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-gray-500">Project</dt>
            <dd className="mt-1 font-medium">
              {enquiry.project.code} — {enquiry.project.name}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-gray-500">Source</dt>
            <dd className="mt-1 font-medium">
              {enquiry.source.replaceAll("_", " ")}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-gray-500">Assigned staff</dt>
            <dd className="mt-1 font-medium">
              {enquiry.assignedStaff?.fullName || "Unassigned"}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-gray-500">Created</dt>
            <dd className="mt-1 font-medium">
              {enquiry.createdAt.toLocaleString("en-IN")}
            </dd>
          </div>
        </dl>

        <div className="mt-5">
          <h3 className="text-sm font-medium text-gray-500">Notes</h3>
          <p className="mt-1 whitespace-pre-wrap">
            {enquiry.notes || "No notes added"}
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-gray-200 pt-5">
            {enquiry.customer.residenceType && (
              <Link
                href={`/sales/enquiries/${enquiry.id}/walk-in`}
                className="inline-flex items-center justify-center rounded-lg border border-blue-700 px-4 py-2 text-sm font-medium text-blue-700 transition hover:bg-blue-50"
              >
                {!enquiry.walkInForm
                  ? "Open Walk-in Form"
                  : enquiry.walkInForm.status === "COMPLETED"
                    ? "View Walk-in Form"
                    : "Continue Walk-in Form"}
              </Link>
            )}
            {canCreateEoi && <CreateEoiButton enquiryId={enquiry.id} />}
            {canCreateDirectOffer && <CreateDirectOfferButton enquiryId={enquiry.id} />}
          </div>
        </div>
      </div>
    </main>
  );
}
