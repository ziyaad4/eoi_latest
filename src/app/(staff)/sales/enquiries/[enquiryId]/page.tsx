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
    <main className="sales-dashboard enquiry-detail-page">
      <div className="enquiry-detail-topbar">
        <Link href="/sales/enquiries" className="finance-back-link" style={{ marginBottom: 0 }}>
          ← My enquiries
        </Link>
        <Link href="/sales/enquiries/new" className="sales-action-pill sales-action-pill-secondary">
          ＋ Create another enquiry
        </Link>
      </div>

      <section className="enquiry-detail-card">
        <div className="enquiry-detail-hero">
          <div>
            <p className="sales-eyebrow">ENQUIRY RECORD</p>
            <h1 className="enquiry-detail-number">{enquiry.enquiryNumber}</h1>
          </div>
          <span className="badge badge-info">
            {enquiry.status.replaceAll("_", " ")}
          </span>
        </div>

        <div className="enquiry-detail-block">
          <div className="enquiry-detail-block-head">
            <h2>Customer details</h2>
            <span className="field-hint">Lead profile &amp; contact verification</span>
          </div>
          <dl className="enquiry-detail-grid">
            <div>
              <dt>Full name</dt>
              <dd>{enquiry.customer.fullName}</dd>
            </div>
            <div>
              <dt>Mobile number</dt>
              <dd>{enquiry.customer.mobileNumber}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{enquiry.customer.email || "Not provided"}</dd>
            </div>
            <div>
              <dt>Mobile verification</dt>
              <dd>
                <span className={enquiry.customer.mobileVerified ? "badge badge-success" : "badge badge-warning"}>
                  {enquiry.customer.mobileVerified ? "Verified" : "Not verified"}
                </span>
              </dd>
            </div>
          </dl>
        </div>

        <div className="enquiry-detail-block">
          <div className="enquiry-detail-block-head">
            <h2>Enquiry details</h2>
            <span className="field-hint">Project assignment &amp; source</span>
          </div>
          <dl className="enquiry-detail-grid">
            <div>
              <dt>Project</dt>
              <dd>{enquiry.project.code} — {enquiry.project.name}</dd>
            </div>
            <div>
              <dt>Source</dt>
              <dd>{enquiry.source.replaceAll("_", " ")}</dd>
            </div>
            <div>
              <dt>Assigned staff</dt>
              <dd>{enquiry.assignedStaff?.fullName || "Unassigned"}</dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>{enquiry.createdAt.toLocaleString("en-IN")}</dd>
            </div>
          </dl>
        </div>

        <div className="enquiry-detail-block">
          <div className="enquiry-detail-block-head">
            <h2>Notes</h2>
            <span className="field-hint">Sales remarks</span>
          </div>
          <div className="enquiry-notes-box">
            {enquiry.notes || "No notes added"}
          </div>
        </div>

        <div className="enquiry-detail-actions">
          {enquiry.customer.residenceType && (
            <Link
              href={`/sales/enquiries/${enquiry.id}/walk-in`}
              className="btn btn-secondary"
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
      </section>
    </main>
  );
}
