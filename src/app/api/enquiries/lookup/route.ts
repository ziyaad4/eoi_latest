
import { NextResponse } from "next/server";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { prisma } from "../../../../lib/prisma";
import { lookupCustomerInSalesforce } from "../../../../lib/integrations/salesforce/live-lookup";

export const instant = false;

export async function GET(request: Request) {
  const staff = await getCurrentStaff();

  if (!staff) {
    return NextResponse.json(
      { error: "Unauthorized." },
      { status: 401 },
    );
  }

  if (!can(staff.roles, "customer:tag")) {
    return NextResponse.json(
      { error: "Forbidden." },
      { status: 403 },
    );
  }

  const { searchParams } = new URL(request.url);
  const mobileNumber = searchParams.get("mobileNumber")?.trim();
  const projectId = searchParams.get("projectId")?.trim();

  if (
    !mobileNumber ||
    mobileNumber.length > 20 ||
    !projectId ||
    projectId.length > 191
  ) {
    return NextResponse.json(
      { error: "Provide a valid mobile number and project." },
      { status: 400 },
    );
  }

  try {
    const project = await prisma.project.findFirst({
      where: { id: projectId, status: "ACTIVE" },
      select: { id: true },
    });

    if (!project) {
      return NextResponse.json(
        { error: "Active project not found." },
        { status: 404 },
      );
    }

    const customer = await prisma.customer.findUnique({
      where: { mobileNumber },
      select: {
        id: true,
        fullName: true,
        mobileNumber: true,
        email: true,
        mobileVerified: true,
        enquiries: {
          select: {
            id: true,
            enquiryNumber: true,
            projectId: true,
            source: true,
            status: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!customer) {
      return NextResponse.json({
        customerExists: false,
        sameProjectEnquiry: null,
        hasOtherProjectEnquiry: false,
      });
    }

    const sameProjectEnquiry =
      customer.enquiries.find(
        (enquiry) => enquiry.projectId === projectId,
      ) ?? null;

    const hasOtherProjectEnquiry = customer.enquiries.some(
      (enquiry) => enquiry.projectId !== projectId,
    );

    return NextResponse.json({
      customerExists: true,
      customer: {
        id: customer.id,
        fullName: customer.fullName,
        mobileNumber: customer.mobileNumber,
        email: customer.email,
        mobileVerified: customer.mobileVerified,
      },
      sameProjectEnquiry,
      hasOtherProjectEnquiry,
    });
  } catch (error) {
    console.error("Customer lookup failed:", error);

    return NextResponse.json(
      { error: "Unable to look up the customer. Please try again." },
      { status: 500 },
    );
  }
}
