
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { enqueueSalesforceSync } from "@/src/lib/integrations/salesforce/sync-queue";
import { processSalesforceSyncBatch } from "@/src/lib/integrations/salesforce/sync-processor";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";

export const instant = false;

type RouteParams = {
  params: Promise<{ enquiryId: string }>;
};

type WalkInEnquiryAccess = {
  projectId: string;
  assignedStaffId: string | null;
  taggedById: string | null;
};

async function canAccessWalkInEnquiry(
  staff: NonNullable<Awaited<ReturnType<typeof getCurrentStaff>>>,
  enquiry: WalkInEnquiryAccess,
  requireCreate: boolean,
) {
  const [canReadTeam, canReadOwn, canCreate] = await Promise.all([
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
    requireCreate
      ? hasEffectivePermission({
          staffId: staff.id,
          permission: "enquiry:create",
          projectId: enquiry.projectId,
        })
      : Promise.resolve(true),
  ]);

  const isOwner = enquiry.assignedStaffId === staff.id;
  const isTagger = staff.roles.includes("GRE") && enquiry.taggedById === staff.id;

  return canCreate && (canReadTeam || (canReadOwn && isOwner) || isTagger);
}

async function getValidatedSelectedLocationIds(
  enquiryId: string,
  body: Record<string, unknown>
): Promise<string[] | undefined | null> {
  if (!Object.prototype.hasOwnProperty.call(body, "selectedLocationIds")) {
    return undefined;
  }

  const value = body.selectedLocationIds;

  if (
    !Array.isArray(value) ||
    !value.every((id): id is string => typeof id === "string" && id.length > 0) ||
    new Set(value).size !== value.length
  ) {
    return null;
  }

  const ids = value as string[];

  if (ids.length === 0) return [];

  const existingForm = await prisma.walkInForm.findUnique({
    where: { enquiryId },
    select: {
      selectedLocations: {
        select: { locationId: true },
      },
    },
  });

  const previouslySelectedIds =
    existingForm?.selectedLocations.map((item) => item.locationId) ?? [];

  const validLocations = await prisma.interestedLocation.findMany({
    where: {
      id: { in: ids },
      OR: [
        { isActive: true },
        { id: { in: previouslySelectedIds } },
      ],
    },
    select: { id: true },
  });

  return validLocations.length === ids.length ? ids : null;
}

export async function GET(
  _request: NextRequest,
  { params }: RouteParams
) {
  try {
    const staff = await getCurrentStaff();

    if (!staff) {
      return NextResponse.json(
        { message: "Unauthorized" },
        { status: 401 }
      );
    }

    const { enquiryId } = await params;

    const enquiry = await prisma.enquiry.findUnique({
      where: { id: enquiryId },
      select: {
  id: true,
  projectId: true,
  assignedStaffId: true,
  taggedById: true,
  customer: {
    select: {
      residenceType: true,
    },
  },
  walkInForm: {
    include: {
      selectedLocations: {
        select: {
          locationId: true,
          location: {
            select: {
              id: true,
              name: true,
              city: true,
              state: true,
              isActive: true,
            },
          },
        },
      },
    },
  },
},
    });

    if (!enquiry) {
      return NextResponse.json(
        { message: "Enquiry not found" },
        { status: 404 }
      );
    }

if (!(await canAccessWalkInEnquiry(staff, enquiry, false))) {
  return NextResponse.json(
    { message: "Forbidden" },
    { status: 403 }
  );
}

    const availableLocations = await prisma.interestedLocation.findMany({
  where: {
    isActive: true,
  },
  select: {
    id: true,
    name: true,
    city: true,
    state: true,
    isActive: true,
  },
  orderBy: [
    { state: "asc" },
    { city: "asc" },
    { name: "asc" },
  ],
});

return NextResponse.json({
  form: enquiry.walkInForm,
  availableLocations,
});
  } catch (error) {
    console.error("Walk-in form GET error:", error);

    return NextResponse.json(
      { message: "Failed to load Walk-in Form" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: RouteParams
) {
  try {
    const staff = await getCurrentStaff();

    if (!staff) {
      return NextResponse.json(
        { message: "Unauthorized" },
        { status: 401 }
      );
    }

    const { enquiryId } = await params;
    const body = await request.json();

    const enquiry = await prisma.enquiry.findUnique({
      where: { id: enquiryId },
      select: {
        id: true,
        projectId: true,
        assignedStaffId: true,
        taggedById: true,
        customer: {
          select: { residenceType: true },
        },
      },
    });

    if (!enquiry) {
      return NextResponse.json(
        { message: "Enquiry not found" },
        { status: 404 }
      );
    }
if (!(await canAccessWalkInEnquiry(staff, enquiry, true))) {
  return NextResponse.json(
    { message: "Forbidden" },
    { status: 403 }
  );
}

    const selectedLocationIds = await getValidatedSelectedLocationIds(
      enquiryId,
      body
    );

    if (selectedLocationIds === null) {
      return NextResponse.json(
        { message: "Invalid or inactive interested location selected." },
        { status: 400 }
      );
    }

    const allowedFields = [
      "professionWithCompany",
      "dateOfBirth",
      "age",
      "address",
      "pinCode",
      "city",
      "state",
      "nriAlternativeMobile",
      "internationalMarket",
      "investmentAmount",
      "purposeOfBuying",
      "possessionTimeline",
      "realEstateType",
      "typology",
      "otherLocations",
    ] as const;

    const data: Record<string, unknown> = {};

    for (const field of allowedFields) {
      if (Object.prototype.hasOwnProperty.call(body, field)) {
        data[field] = body[field];
      }
    }

    if (data.dateOfBirth === "") {
      data.dateOfBirth = null;
    } else if (typeof data.dateOfBirth === "string") {
      const parsedDate = new Date(data.dateOfBirth);

      if (Number.isNaN(parsedDate.getTime())) {
        return NextResponse.json(
          { message: "Invalid date of birth" },
          { status: 400 }
        );
      }

      data.dateOfBirth = parsedDate;
    }

    if (data.age === "") data.age = null;
    if (data.age !== undefined && data.age !== null) {
      const age = Number(data.age);

      if (!Number.isInteger(age) || age < 1 || age > 120) {
        return NextResponse.json(
          { message: "Invalid age" },
          { status: 400 }
        );
      }

      data.age = age;
    }

    if (data.investmentAmount === "") {
      data.investmentAmount = null;
    } else if (data.investmentAmount !== undefined &&
               data.investmentAmount !== null) {
      const amount = Number(data.investmentAmount);

      if (!Number.isFinite(amount) || amount < 0) {
        return NextResponse.json(
          { message: "Invalid investment amount" },
          { status: 400 }
        );
      }

      data.investmentAmount = amount;
    }

    for (const field of [
      "professionWithCompany",
      "address",
      "pinCode",
      "city",
      "state",
      "nriAlternativeMobile",
      "internationalMarket",
      "purposeOfBuying",
      "possessionTimeline",
      "realEstateType",
      "typology",
      "otherLocations",
    ] as const) {
      if (data[field] !== undefined && data[field] !== null &&
          typeof data[field] !== "string") {
        return NextResponse.json(
          { message: `Invalid value for ${field}` },
          { status: 400 }
        );
      }
    }

    const form = await prisma.$transaction(async (tx) => {
      const savedForm = await tx.walkInForm.upsert({
        where: { enquiryId },
        create: {
          enquiryId,
          ...data,
        },
        update: data,
      });

      if (selectedLocationIds !== undefined) {
        await tx.walkInFormLocation.deleteMany({
          where: {
            walkInFormId: savedForm.id,
            ...(selectedLocationIds.length > 0
              ? { locationId: { notIn: selectedLocationIds } }
              : {}),
          },
        });

        if (selectedLocationIds.length > 0) {
          await tx.walkInFormLocation.createMany({
            data: selectedLocationIds.map((locationId) => ({
              walkInFormId: savedForm.id,
              locationId,
            })),
            skipDuplicates: true,
          });
        }
      }

      return savedForm;
    });

    return NextResponse.json({
      message: "Draft saved successfully",
      form,
    });
  } catch (error) {
    console.error("Walk-in form PATCH error:", error);

    return NextResponse.json(
      { message: "Failed to save Walk-in Form draft" },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: RouteParams
) {
  try {
    const staff = await getCurrentStaff();

    if (!staff) {
      return NextResponse.json(
        { message: "Unauthorized" },
        { status: 401 }
      );
    }

    const { enquiryId } = await params;
    const body = await request.json();

    const enquiry = await prisma.enquiry.findUnique({
      where: { id: enquiryId },
      select: {
        id: true,
        projectId: true,
        assignedStaffId: true,
        taggedById: true,
        customer: {
          select: {
            residenceType: true,
          },
        },
        walkInForm: true,
      },
    });

    if (!enquiry) {
      return NextResponse.json(
        { message: "Enquiry not found" },
        { status: 404 }
      );
    }

   if (!(await canAccessWalkInEnquiry(staff, enquiry, true))) {
  return NextResponse.json(
    { message: "Forbidden" },
    { status: 403 }
  );
}

    const selectedLocationIds = await getValidatedSelectedLocationIds(
      enquiryId,
      body
    );

    if (selectedLocationIds === null) {
      return NextResponse.json(
        { message: "Invalid or inactive interested location selected." },
        { status: 400 }
      );
    }

    const residenceType = enquiry.customer.residenceType;

    if (!residenceType) {
      return NextResponse.json(
        { message: "Customer residential status is missing." },
        { status: 400 }
      );
    }

    const requiredFields: string[] = [];

    if (!body.dateOfBirth ) {
      requiredFields.push("Date of Birth");
    }

    if (residenceType !== "NRI") {
      if (!body.pinCode?.trim()) {
        requiredFields.push("Pin Code");
      } else if (!/^\d{6}$/.test(body.pinCode.trim())) {
        requiredFields.push("Valid 6-digit Pin Code");
      }
    }

    if (residenceType === "NRI" && !body.nriAlternativeMobile?.trim()) {
      requiredFields.push("NRI Alternative Mobile Number");
    }

    if (!body.realEstateType?.trim()) {
      requiredFields.push("Type of Real Estate");
    }

    if (!body.typology?.trim()) {
      requiredFields.push("Typology");
    }

    if (requiredFields.length > 0) {
      return NextResponse.json(
        {
          message: "Please complete all mandatory fields.",
          missingFields: requiredFields,
        },
        { status: 400 }
      );
    }

const dateOfBirth = new Date(body.dateOfBirth);
    if (Number.isNaN(dateOfBirth.getTime())) {
  return NextResponse.json(
    { message: "Invalid date of birth." },
    { status: 400 }
  );
}

    if (dateOfBirth > new Date()) {
      return NextResponse.json(
        { message: "Date of birth cannot be in the future." },
        { status: 400 }
      );
    }

    const today = new Date();

let age = today.getFullYear() - dateOfBirth.getFullYear();

const hasHadBirthday =
  today.getMonth() > dateOfBirth.getMonth() ||
  (today.getMonth() === dateOfBirth.getMonth() &&
    today.getDate() >= dateOfBirth.getDate());

if (!hasHadBirthday) {
  age--;
}

if (age < 0 || age > 120) {
  return NextResponse.json(
    { message: "Please enter a valid Date of Birth." },
    { status: 400 }
  );
}

    const investmentAmount =
      body.investmentAmount !== "" &&
      body.investmentAmount != null
        ? Number(body.investmentAmount)
        : null;

    if (
      investmentAmount !== null &&
      (!Number.isFinite(investmentAmount) || investmentAmount < 0)
    ) {
      return NextResponse.json(
        { message: "Invalid investment amount." },
        { status: 400 }
      );
    }

    const formData = {
      professionWithCompany: body.professionWithCompany || null,
      dateOfBirth,
      age,
      address: body.address || null,
      pinCode: body.pinCode || null,
      city: body.city || null,
      state: body.state || null,
      nriAlternativeMobile: body.nriAlternativeMobile || null,
      internationalMarket: body.internationalMarket || null,
      investmentAmount,
      purposeOfBuying: body.purposeOfBuying || null,
      possessionTimeline: body.possessionTimeline || null,
      realEstateType: body.realEstateType,
      typology: body.typology,
      otherLocations: body.otherLocations || null,
      status: "COMPLETED" as const,
      completedAt: new Date(),
    };

    const form = await prisma.$transaction(async (tx) => {
      const savedForm = await tx.walkInForm.upsert({
        where: { enquiryId },
        create: {
          enquiryId,
          ...formData,
        },
        update: formData,
      });

      if (selectedLocationIds !== undefined) {
        await tx.walkInFormLocation.deleteMany({
          where: {
            walkInFormId: savedForm.id,
            ...(selectedLocationIds.length > 0
              ? { locationId: { notIn: selectedLocationIds } }
              : {}),
          },
        });

        if (selectedLocationIds.length > 0) {
          await tx.walkInFormLocation.createMany({
            data: selectedLocationIds.map((locationId) => ({
              walkInFormId: savedForm.id,
              locationId,
            })),
            skipDuplicates: true,
          });
        }
      }

      return savedForm;
    });

    return NextResponse.json({
      success: true,
      message: "Walk-in Form submitted successfully.",
      form,
    });
  } catch (error) {
    console.error("Walk-in form submission error:", error);

    return NextResponse.json(
      { message: "Failed to submit Walk-in Form." },
      { status: 500 }
    );
  }
}

