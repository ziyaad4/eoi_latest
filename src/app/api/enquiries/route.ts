
import { NextResponse } from "next/server";
import { getCurrentStaff } from "../../../lib/current-staff";
import { can } from "../../../lib/permissions";
import { prisma } from "../../../lib/prisma";
import { randomUUID } from "node:crypto";
import { validateEnquiryInput } from "../../../lib/enquiry-rules";

export const instant = false;

export async function POST(request: Request) {
  const staff = await getCurrentStaff();

  if (!staff) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  if (!can(staff.role, "enquiry:create")) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 400 },
    );
  }

  const enquiryInput = validateEnquiryInput(body);

  if (!enquiryInput) {
    return NextResponse.json(
      { error: "Please provide valid enquiry details." },
      { status: 400 },
    );
  }

  const project = await prisma.project.findFirst({
    where: { id: enquiryInput.projectId, status: "ACTIVE" },
    select: { id: true },
  });

  if (!project) {
    return NextResponse.json(
      { error: "Active project not found." },
      { status: 404 },
    );
  }

  try {
    const enquiry = await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.upsert({
        where: { mobileNumber: enquiryInput.mobileNumber },
        update: {
          fullName: enquiryInput.fullName,
          ...(enquiryInput.email ? { email: enquiryInput.email } : {}),
        },
        create: {
          fullName: enquiryInput.fullName,
          mobileNumber: enquiryInput.mobileNumber,
          ...(enquiryInput.email ? { email: enquiryInput.email } : {}),
        },
      });

      

      return tx.enquiry.create({
        data: {
          enquiryNumber: `ENQ-${randomUUID()}`,
          customerId: customer.id,
          projectId: enquiryInput.projectId,
          assignedStaffId: staff.id,
          source: enquiryInput.source,
          notes: enquiryInput.notes || null,
        },
        select: {
          id: true,
          enquiryNumber: true,
          status: true,
          createdAt: true,
        },
      });
    });

    return NextResponse.json({ enquiry }, { status: 201 });
  } catch (error) {
    console.error("Enquiry creation failed:", error);

    return NextResponse.json(
      { error: "Unable to create the enquiry. Please try again." },
      { status: 500 },
    );
  }
}
