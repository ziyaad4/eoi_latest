
import { notFound, redirect } from "next/navigation";
import { getCurrentStaff } from "../../../../../../lib/current-staff";
import { can } from "../../../../../../lib/permissions";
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

  if (
    !can(staff.role, "enquiry:read:own") &&
    !can(staff.role, "enquiry:read:team")
  ) {
    notFound();
  }

  const { enquiryId } = await params;

  const enquiry = await prisma.enquiry.findUnique({
    where: { id: enquiryId },
    select: {
      id: true,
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

const isOwner = enquiry.assignedStaffId === staff.id;

const isTagger =
  staff.role === "GRE" && enquiry.taggedById === staff.id;

const hasTeamAccess = can(staff.role, "enquiry:read:team");

if (!hasTeamAccess && !isOwner && !isTagger) {
  notFound();
}
  if (!enquiry.customer.residenceType) {
    notFound();
  }

  return (

  <main className="min-h-screen bg-gray-50 px-4 py-8">
    <WalkInForm
      enquiryId={enquiry.id}
      isGre={staff.role === "GRE"}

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
