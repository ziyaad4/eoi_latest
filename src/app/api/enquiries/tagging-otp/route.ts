
import { NextResponse } from "next/server";
import {
  randomInt,
  randomUUID,
  createHash,
  timingSafeEqual,
} from "node:crypto";
import { cookies } from "next/headers";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { prisma } from "../../../../lib/prisma";
import { enqueueSalesforceSync } from "../../../../lib/integrations/salesforce/sync-queue";
import { processSalesforceSyncBatch } from "../../../../lib/integrations/salesforce/sync-processor";

export const instant = false;

const OTP_COOKIE = "customer_tagging_otp";
const OTP_TTL_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const SOURCE_VALIDITY_MS = 60 * 24 * 60 * 60 * 1000;

type OtpChallenge = {
  id: string;
  taggedById: string;
  fullName: string;
  mobileNumber: string;
  email: string;
  projectId: string;
  residenceType: "LOCAL" | "NRI" | "OUTSTATION";
  customerSourceType: "DIRECT" | "PARTNER" | "REFERENCE";
  sourceDetails: string;
  attendingSmId: string;
  source:
    | "WALK_IN"
    | "VIDEO_CALL"
    | "PHONE_CALL"
    | "WEBSITE"
    | "REFERRAL"
    | "OTHER";
  notes: string;
  otpHash: string;
  expiresAt: number;
  attempts: number;
  salesExecutiveId: string;
};

// Development-only challenge storage.
// Challenges are lost when the server restarts.
const challenges = new Map<string, OtpChallenge>();

function hashOtp(otp: string) {
  return createHash("sha256").update(otp).digest("hex");
}

function isOneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
): value is T {
  return typeof value === "string" && allowed.includes(value as T);
}

export async function POST(request: Request) {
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

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 400 },
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { error: "Invalid request." },
      { status: 400 },
    );
  }

  const {
    action,
    salesExecutiveId,
    fullName,
    mobileNumber,
    email,
    projectId,
    residenceType,
    customerSourceType,
    sourceDetails,
    attendingSmId,
    source,
    notes,
    otp,
  } = body as Record<string, unknown>;

  if (
    typeof mobileNumber !== "string" ||
    !/^\+[1-9]\d{7,14}$/.test(mobileNumber) ||
    typeof projectId !== "string" ||
    !projectId.trim()
  ) {
    return NextResponse.json(
      {
        error:
          "Enter a valid mobile number with country code and project.",
      },
      { status: 400 },
    );
  }

  const jar = await cookies();

  // STEP 1: Request OTP
  if (action === "request") {
    
    if (
      typeof salesExecutiveId !== "string" ||
      !salesExecutiveId.trim() ||
      salesExecutiveId.length > 191 ||
       typeof fullName !== "string" ||
      !fullName.trim() ||
      fullName.trim().length > 191 ||
      (email !== undefined &&
        email !== null &&
        typeof email !== "string") ||
      (typeof email === "string" && email.length > 191) ||
      !isOneOf(residenceType, [
        "LOCAL",
        "NRI",
        "OUTSTATION",
      ] as const) ||
      !isOneOf(customerSourceType, [
        "DIRECT",
        "PARTNER",
        "REFERENCE",
      ] as const) ||
      !isOneOf(source, [
        "WALK_IN",
        "VIDEO_CALL",
        "PHONE_CALL",
        "WEBSITE",
        "REFERRAL",
        "OTHER",
      ] as const) ||
      (sourceDetails !== undefined &&
        typeof sourceDetails !== "string") ||
      (typeof sourceDetails === "string" &&
        sourceDetails.length > 500) ||
      (attendingSmId !== undefined &&
        typeof attendingSmId !== "string") ||
      (typeof attendingSmId === "string" &&
        attendingSmId.length > 191) ||
      (notes !== undefined && typeof notes !== "string") ||
      (typeof notes === "string" && notes.length > 5000)
    ) {
      return NextResponse.json(
        { error: "Please provide valid customer-tagging details." },
        { status: 400 },
      );
    }

    const project = await prisma.project.findFirst({
      where: {
        id: projectId,
        status: "ACTIVE",
      },
      select: { id: true },
    });

    if (!project) {
      return NextResponse.json(
        { error: "Active project not found." },
        { status: 404 },
      );
    }
    const salesExecutive = await prisma.staffUser.findFirst({
  where: {
    id: salesExecutiveId,
    role: "SALES_EXECUTIVE",
    isActive: true,
  },
  select: { id: true },
});

if (!salesExecutive) {
  return NextResponse.json(
    { error: "Selected Sales Executive was not found or is inactive." },
    { status: 400 },
  );
}

    if (attendingSmId) {
      const manager = await prisma.staffUser.findFirst({
        where: {
          id: attendingSmId,
          role: "SALES_MANAGER",
          isActive: true,
        },
        select: { id: true },
      });

      if (!manager) {
        return NextResponse.json(
          {
            error:
              "Selected Sales Manager was not found or is inactive.",
          },
          { status: 400 },
        );
      }
    }

    const code = String(randomInt(100000, 1000000));
    const id = randomUUID();

    challenges.set(id, {
      id,
      taggedById: staff.id,
      salesExecutiveId: salesExecutive.id,
      fullName: fullName.trim(),
      mobileNumber,
      email: typeof email === "string" ? email.trim() : "",
      projectId,
      residenceType,
      customerSourceType,
      sourceDetails:
        typeof sourceDetails === "string"
          ? sourceDetails.trim()
          : "",
      attendingSmId:
        typeof attendingSmId === "string"
          ? attendingSmId.trim()
          : "",
      source,
      notes: typeof notes === "string" ? notes.trim() : "",
      otpHash: hashOtp(code),
      expiresAt: Date.now() + OTP_TTL_MS,
      attempts: 0,
    });

    jar.set(OTP_COOKIE, id, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 300,
    });

    console.info(
      `[CUSTOMER TAGGING OTP] ${code} (expires in 5 minutes)`,
    );

    return NextResponse.json({
      message: "OTP generated. Check the Next.js terminal.",
    });
  }

  // STEP 2: Verify OTP and save the customer-project enquiry
  if (action === "verify") {
    if (typeof otp !== "string" || !/^\d{6}$/.test(otp)) {
      return NextResponse.json(
        { error: "Enter the 6-digit OTP." },
        { status: 400 },
      );
    }
    

    const id = jar.get(OTP_COOKIE)?.value;
    const challenge = id ? challenges.get(id) : undefined;

    if (
      !challenge ||
      challenge.mobileNumber !== mobileNumber ||
      challenge.projectId !== projectId
    ) {
      return NextResponse.json(
        { error: "Request a new OTP first." },
        { status: 400 },
      );
    }
    if (challenge.taggedById !== staff.id) {
  return NextResponse.json(
    { error: "Only the staff member who requested this OTP can verify it." },
    { status: 403 },
  );
}

    if (Date.now() > challenge.expiresAt) {
      challenges.delete(challenge.id);
      jar.delete(OTP_COOKIE);

      return NextResponse.json(
        { error: "OTP expired. Request a new one." },
        { status: 400 },
      );
    }

    if (challenge.attempts >= MAX_ATTEMPTS) {
      challenges.delete(challenge.id);
      jar.delete(OTP_COOKIE);

      return NextResponse.json(
        { error: "Too many attempts. Request a new OTP." },
        { status: 429 },
      );
    }

    challenge.attempts += 1;

    const submittedHash = Buffer.from(hashOtp(otp), "hex");
    const expectedHash = Buffer.from(challenge.otpHash, "hex");

    if (!timingSafeEqual(submittedHash, expectedHash)) {
      return NextResponse.json(
        { error: "Incorrect OTP." },
        { status: 400 },
      );
    }

    try {
      const project = await prisma.project.findFirst({
        where: {
          id: challenge.projectId,
          status: "ACTIVE",
        },
        select: { id: true },
      });

      if (!project) {
        return NextResponse.json(
          { error: "The project is no longer active." },
          { status: 400 },
        );
      }
      const activeSalesExecutive = await prisma.staffUser.findFirst({
  where: {
    id: challenge.salesExecutiveId,
    role: "SALES_EXECUTIVE",
    isActive: true,
  },
  select: { id: true },
});

if (!activeSalesExecutive) {
  return NextResponse.json(
    {
      error:
        "The selected Sales Executive is no longer active. Request a new OTP.",
    },
    { status: 400 },
  );
}

      const result = await prisma.$transaction(async (tx) => {
        const customer = await tx.customer.findUnique({
          where: {
            mobileNumber: challenge.mobileNumber,
          },
          select: {
            id: true,
            enquiries: {
              select: { id: true },
              take: 1,
            },
          },
        });

            const sameProjectEnquiry = customer
    ? await tx.enquiry.findFirst({
        where: {
            customerId: customer.id,
            projectId: challenge.projectId,
        },
        orderBy: { createdAt: "desc" },
        select: {
            id: true,
            enquiryNumber: true,
            lastOtpTaggedAt: true,
        },
        })
    : null;

        const now = new Date();

        // A source tagged within the previous 60 days remains valid.
        // This implementation blocks retagging because Walk-in Form
        // completion is not currently stored in the schema.
        if (
          sameProjectEnquiry?.lastOtpTaggedAt &&
          now.getTime() -
            sameProjectEnquiry.lastOtpTaggedAt.getTime() <=
            SOURCE_VALIDITY_MS
        ) {
          return {
            blocked: true as const,
            enquiryNumber: sameProjectEnquiry.enquiryNumber,
          };
        }

        let customerId: string;

        if (!customer) {
          const createdCustomer = await tx.customer.create({
            data: {
              fullName: challenge.fullName,
              mobileNumber: challenge.mobileNumber,
              email: challenge.email || null,
              mobileVerified: true,
              residenceType: challenge.residenceType,
            },
            select: { id: true },
          });

          customerId = createdCustomer.id;
        } else {
          customerId = customer.id;

          // Preserve existing customer details when they already have
          // an enquiry. This avoids overwriting details that may be
          // read-only under the BRD's repeat-customer rules.
          if (customer.enquiries.length === 0) {
            await tx.customer.update({
              where: { id: customer.id },
              data: {
                fullName: challenge.fullName,
                email: challenge.email || null,
                mobileVerified: true,
                residenceType: challenge.residenceType,
              },
            });
          } else {
            await tx.customer.update({
              where: { id: customer.id },
              data: { mobileVerified: true },
            });
          }
        }

        const enquiryData = {
          taggedById: challenge.taggedById,
          assignedStaffId: challenge.salesExecutiveId,
          source: challenge.source,
          notes: challenge.notes || null,
          customerSourceType: challenge.customerSourceType,
          sourceDetails: challenge.sourceDetails || null,
          attendingSmId: challenge.attendingSmId || null,
          lastOtpTaggedAt: now,
        };

        if (sameProjectEnquiry) {
          const updatedEnquiry = await tx.enquiry.update({
            where: { id: sameProjectEnquiry.id },
            data: enquiryData,
            select: {
              id: true,
              enquiryNumber: true,
              status: true,
            },
          });

          return {
            blocked: false as const,
            enquiry: updatedEnquiry,
            updatedExisting: true,
          };
        }

        const createdEnquiry = await tx.enquiry.create({
          data: {
            enquiryNumber: `ENQ-${randomUUID()}`,
            customerId,
            projectId: challenge.projectId,
            ...enquiryData,
          },
          select: {
            id: true,
            enquiryNumber: true,
            status: true,
          },
        });

        return {
          blocked: false as const,
          enquiry: createdEnquiry,
          updatedExisting: false,
        };
      });

      // Don't consume the challenge until the database operation finishes.
      challenges.delete(challenge.id);
      jar.delete(OTP_COOKIE);

      if (!result.blocked) {
        void processSalesforceSyncBatch(10).catch(() => {});
      }

      if (result.blocked) {
        return NextResponse.json(
          {
            error:
              "This customer is already tagged to this project and the source is still valid. Retagging is not allowed yet.",
            enquiryNumber: result.enquiryNumber,
          },
          { status: 409 },
        );
      }

      return NextResponse.json(
        {
          verified: true,
          tagged: true,
          updatedExisting: result.updatedExisting,
          enquiry: result.enquiry,
          message: result.updatedExisting
            ? "OTP verified. Existing enquiry updated."
            : "OTP verified. Customer tagged to the project.",
        },
        { status: result.updatedExisting ? 200 : 201 },
      );
    } catch (error) {
      console.error("Customer tagging failed:", error);

      return NextResponse.json(
        {
          error:
            "OTP was valid, but customer tagging could not be saved. Please try again.",
        },
        { status: 500 },
      );
    }
  }
  

  return NextResponse.json(
    { error: "Action must be 'request' or 'verify'." },
    { status: 400 },
  );
}
