
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { can } from "@/src/lib/permissions";

export const instant = false;

type RouteParams = {
  params: Promise<{ enquiryId: string }>;
};

export async function GET(
  _request: NextRequest,
  { params }: RouteParams
) {
  try {
    const staff = await getCurrentStaff();

    if (!staff || !can(staff.role, "enquiry:read:own") &&
        !can(staff.role, "enquiry:read:team")) {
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
        assignedStaffId: true,
        taggedById: true,
        customer: {
          select: { residenceType: true },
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

const isOwner = enquiry.assignedStaffId === staff.id;

const isTagger =
  staff.role === "GRE" && enquiry.taggedById === staff.id;

const hasTeamAccess = can(staff.role, "enquiry:read:team");

if (!hasTeamAccess && !isOwner && !isTagger) {
  return NextResponse.json(
    { message: "Forbidden" },
    { status: 403 }
  );
}

    return NextResponse.json({
      form: enquiry.walkInForm,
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

    if (!staff || !can(staff.role, "enquiry:create")) {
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
const isOwner = enquiry.assignedStaffId === staff.id;

const isTagger =
  staff.role === "GRE" && enquiry.taggedById === staff.id;

const hasTeamAccess = can(staff.role, "enquiry:read:team");

if (!hasTeamAccess && !isOwner && !isTagger) {
  return NextResponse.json(
    { message: "Forbidden" },
    { status: 403 }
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

    const form = await prisma.walkInForm.upsert({
      where: { enquiryId },
      create: {
        enquiryId,
        ...data,
      },
      update: data,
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

    if (!staff || !can(staff.role, "enquiry:create")) {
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

   const isOwner = enquiry.assignedStaffId === staff.id;

const isTagger =
  staff.role === "GRE" && enquiry.taggedById === staff.id;

const hasTeamAccess = can(staff.role, "enquiry:read:team");

if (!hasTeamAccess && !isOwner && !isTagger) {
  return NextResponse.json(
    { message: "Forbidden" },
    { status: 403 }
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

    if (residenceType !== "NRI" && !body.pinCode?.trim()) {
      requiredFields.push("Pin Code");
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

    const form = await prisma.walkInForm.upsert({
      where: { enquiryId },
      create: {
        enquiryId,
        ...formData,
      },
      update: formData,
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

