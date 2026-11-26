import { notFound, redirect } from "next/navigation";
import { getCurrentStaff } from "../../../../../../lib/current-staff";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { prisma } from "../../../../../../lib/prisma";
import WalkInForm from "./WalkInForm";

export const instant = false;

type PageProps = {
  params: Promise<{ enquiryId: string }>;
};

export default async function WalkInPage({ params }: PageProps) {
  const staff = await getCurrentStaff();

  if (!staff) {
    redirect("/");
  }

  const { enquiryId } = await params;

  const enquiry = await prisma.enquiry.findUnique({
    where: { id: enquiryId },
    select: {
      id: true,
      projectId: true,
      enquiryNumber: true,
      assignedStaffId: true,
      taggedById: true,
      customer: {
        select: {
          fullName: true,
          mobileNumber: true,
          email: true,
          residenceType: true,
        },
      },
      project: {
        select: {
          name: true,
          code: true,
        },
      },
      walkInForm: true,
    },
  });

  if (!enquiry) {
    notFound();
  }

  const [canReadTeam, canReadOwn, canCreateEnquiry] = await Promise.all([
    hasEffectivePermission({
      staffId: staff.id,
      permission: "enquiry:read:team",
      projectId: enquiry.projectId,
    }),
    hasEffectivePermission({
      staffId: staff.id,
      permission: "enquiry:read:own",
      projectId: enquiry.projectId,
    }),
    hasEffectivePermission({
      staffId: staff.id,
      permission: "enquiry:create",
      projectId: enquiry.projectId,
    }),
  ]);

  const isOwner = enquiry.assignedStaffId === staff.id;
  const isTagger = staff.roles.includes("GRE") && enquiry.taggedById === staff.id;

  if (
    !canCreateEnquiry ||
    (!canReadTeam && !(canReadOwn && isOwner) && !isTagger)
  ) {
    notFound();
  }

  if (!enquiry.customer.residenceType) {
    notFound();
  }

  return (
    <main className="sales-dashboard walkin-form-page">
      <WalkInForm
        enquiryId={enquiry.id}
        enquiryNumber={enquiry.enquiryNumber}
        isGre={staff.roles.includes("GRE")}
        customer={{
          fullName: enquiry.customer.fullName,
          mobileNumber: enquiry.customer.mobileNumber,
          email: enquiry.customer.email,
          residenceType: enquiry.customer.residenceType,
        }}
        project={{
          name: enquiry.project.name,
          code: enquiry.project.code,
        }}
      />
    </main>
  );
}
