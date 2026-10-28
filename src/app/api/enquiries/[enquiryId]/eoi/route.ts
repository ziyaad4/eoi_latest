
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";

import { getCurrentStaff } from "../../../../../lib/current-staff";
import { can } from "../../../../../lib/permissions";
import { prisma } from "../../../../../lib/prisma";
import { EOIStatus } from "../../../../../generated/prisma/client";
import { getEoiCreationFailure } from "../../../../../lib/eoi-rules";

export const instant = false;

type RouteContext = {
  params: Promise<{ enquiryId: string }>;
};

export async function POST(
  _request: Request,
  { params }: RouteContext
) {
  const staff = await getCurrentStaff();

  if (!staff) {
    return NextResponse.json(
      { error: "Please log in to continue." },
      { status: 401 }
    );
  }

  if (!can(staff.role, "eoi:create")) {
    return NextResponse.json(
      { error: "You don't have permission to create an EOI." },
      { status: 403 }
    );
  }

  const { enquiryId } = await params;

  try {
    const result = await prisma.$transaction(async (tx) => {
      // Serialize creation attempts for this enquiry. There is no schema-level
      // unique constraint on EOI.enquiryId, so lock the parent before checking.
      const lockedEnquiries = await tx.$queryRaw<{ id: string }[]>`
        SELECT id
        FROM Enquiry
        WHERE id = ${enquiryId}
        FOR UPDATE
      `;

      if (lockedEnquiries.length === 0) {
        return { error: "Enquiry not found.", status: 404 as const };
      }

      const enquiry = await tx.enquiry.findUnique({
        where: { id: enquiryId },
        select: {
          id: true,
          customerId: true,
          projectId: true,
          assignedStaffId: true,
          status: true,
          project: {
            select: {
              status: true,
              eoiAmount: true,
            },
          },
        },
      });

      if (!enquiry) {
        return { error: "Enquiry not found.", status: 404 as const };
      }

      const creationFailure = getEoiCreationFailure({
        role: staff.role,
        staffId: staff.id,
        assignedStaffId: enquiry.assignedStaffId,
        projectStatus: enquiry.project.status,
        enquiryStatus: enquiry.status,
        hasPositiveAmount: enquiry.project.eoiAmount.greaterThan(0),
      });

      if (creationFailure) {
        return creationFailure;
      }

      const existing = await tx.eOI.findFirst({
        where: {
          enquiryId: enquiry.id,
          status: { not: EOIStatus.CANCELLED },
        },
        select: { id: true, eoiNumber: true },
      });

      if (existing) {
        return {
          error: "An EOI already exists for this enquiry.",
          status: 409 as const,
          existingEoiId: existing.id,
        };
      }

      const eoi = await tx.eOI.create({
        data: {
          eoiNumber: `EOI-${randomUUID()}`,
          customerId: enquiry.customerId,
          projectId: enquiry.projectId,
          enquiryId: enquiry.id,
          createdById: staff.id,
          status: EOIStatus.DRAFT,
          amount: enquiry.project.eoiAmount,
        },
        select: {
          id: true,
          eoiNumber: true,
          amount: true,
          status: true,
        },
      });

      await tx.enquiry.update({
        where: { id: enquiry.id },
        data: { status: "EOI_CREATED" },
      });

      return { eoi, status: 201 as const };
    });

    if ("error" in result) {
      return NextResponse.json(
        {
          error: result.error,
          ...("existingEoiId" in result && result.existingEoiId
            ? { eoiId: result.existingEoiId }
            : {}),
        },
        { status: result.status }
      );
    }

    return NextResponse.json(
      {
        eoi: {
          ...result.eoi,
          amount: result.eoi.amount?.toString() ?? null,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("EOI creation failed:", error);

    return NextResponse.json(
      { error: "Unable to create the EOI. Please try again." },
      { status: 500 }
    );
  }
}
