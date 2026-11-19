import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { can } from "@/src/lib/permissions";
import { prisma } from "@/src/lib/prisma";
import { decideAllotmentApproval } from "./actions";
import styles from "./Approvals.module.css";

export const instant = false;

const typeLabels: Record<string, string> = {
  INVENTORY_HOLD: "Extended unit hold",
  BOOKING_THRESHOLD: "Below-threshold booking",
  UNIT_RELEASE: "Failed-payment unit release",
};

export default async function AllotmentApprovalsPage() {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  if (!can(staff.roles, "approval:decide")) redirect("/dashboard");

  const projectIds = staff.roles.includes("ADMIN")
    ? null
    : (await prisma.projectStaffAccess.findMany({
        where: { staffId: staff.id },
        select: { projectId: true },
      })).map((item) => item.projectId);

  const requests = projectIds && projectIds.length === 0 ? [] : await prisma.approvalRequest.findMany({
    where: {
      status: "PENDING",
      type: { in: ["INVENTORY_HOLD", "BOOKING_THRESHOLD", "UNIT_RELEASE"] },
      offer: projectIds
        ? { is: { projectId: { in: projectIds } } }
        : { isNot: null },
    },
    include: {
      requestedBy: { select: { fullName: true, role: true } },
      offer: {
        select: {
          id: true,
          offerNumber: true,
          inventoryUnit: { select: { code: true, tower: { select: { name: true } } } },
          project: { select: { name: true } },
          customer: { select: { fullName: true } },
        },
      },
      inventoryHold: {
        include: { inventoryUnit: { select: { code: true, tower: { select: { name: true } } } } },
      },
      costSheet: {
        select: { id: true, bookingAmountPaise: true, totalAmountPaise: true, bookingPercentBasisPoints: true },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  return (
    <main className={styles.page}>
      <header className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>PROPERTY OPERATIONS / GOVERNANCE</span>
          <h1>Allotment approvals</h1>
          <p>Review extended holds, below-threshold bookings and unit release requests for your assigned projects.</p>
        </div>
        <div className={styles.count}><strong>{requests.length}</strong><span>Pending</span></div>
      </header>

      {requests.length === 0 ? (
        <section className={styles.empty}>
          <span aria-hidden="true">✓</span>
          <h2>No approvals pending</h2>
          <p>New allotment approval requests for your assigned projects will appear here.</p>
        </section>
      ) : (
        <div className={styles.list}>
          {requests.map((request) => {
            const offer = request.offer;
            if (!offer) return null;
            const unit = request.inventoryHold?.inventoryUnit;
            const costSheet = request.costSheet;
            return (
              <article className={styles.card} key={request.id}>
                <div className={styles.cardTop}>
                  <div>
                    <span className={styles.type}>{typeLabels[request.type] ?? request.type}</span>
                    <h2>{request.title}</h2>
                    <p>{offer.customer.fullName} · {offer.project.name} · {offer.offerNumber}</p>
                  </div>
                  <span className={styles.pending}>Pending decision</span>
                </div>
                <p className={styles.details}>{request.details}</p>
                {(unit || offer.inventoryUnit) && <div className={styles.meta}><span>Unit</span><strong>{(unit ?? offer.inventoryUnit)?.tower?.name ?? "Tower"} / {(unit ?? offer.inventoryUnit)?.code}</strong></div>}
                {costSheet && (
                  <div className={styles.meta}>
                    <span>Booking amount · {costSheet.bookingPercentBasisPoints / 100}%</span>
                    <strong>₹{(Number(costSheet.bookingAmountPaise) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })} of ₹{(Number(costSheet.totalAmountPaise) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</strong>
                  </div>
                )}
                <div className={styles.requestedBy}>Requested by {request.requestedBy.fullName} · {request.requestedBy.role.replaceAll("_", " ")}</div>
                <form className={styles.decisionForm}>
                  <label htmlFor={`decision-${request.id}`}>Decision note (optional)</label>
                  <textarea id={`decision-${request.id}`} name="decisionNote" rows={2} maxLength={1000} placeholder="Add a reason or conditions for this decision"/>
                  <div className={styles.actions}>
                    <button formAction={decideAllotmentApproval.bind(null, request.id, "REJECT")} className={styles.rejectButton}>Reject</button>
                    <button formAction={decideAllotmentApproval.bind(null, request.id, "APPROVE")} className={styles.approveButton}>Approve</button>
                  </div>
                </form>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
