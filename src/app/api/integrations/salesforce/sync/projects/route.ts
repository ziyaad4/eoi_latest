import { NextResponse } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasStaffRole } from "@/src/lib/permissions";
import { prisma } from "@/src/lib/prisma";
import { processSalesforceProjectSyncBatch } from "@/src/lib/integrations/salesforce/project-sync";


export async function POST() {
  const staff = await getCurrentStaff();

  if (!staff) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!hasStaffRole(staff, "ADMIN")) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const projects = await prisma.project.findMany({
      select: { id: true },
      orderBy: { createdAt: "asc" },
    });

    const existingJobs = projects.length
      ? await prisma.salesforceSyncJob.findMany({
          where: {
            entityType: "PROJECT",
            entityId: { in: projects.map((project) => project.id) },
            status: { in: ["PENDING", "PROCESSING", "RETRY", "SUCCEEDED"] },
          },
          select: { entityId: true },
          distinct: ["entityId"],
        })
      : [];
    const alreadyQueuedOrSynced = new Set(existingJobs.map((job) => job.entityId));
    const projectsToQueue = projects.filter(
      (project) => !alreadyQueuedOrSynced.has(project.id)
    );

    if (projectsToQueue.length) {
      await prisma.salesforceSyncJob.createMany({
        data: projectsToQueue.map((project) => ({
          entityType: "PROJECT",
          entityId: project.id,
          status: "PENDING",
          availableAt: new Date(),
        })),
      });
    }

    const processed = await processSalesforceProjectSyncBatch(25);
    const pending = await prisma.salesforceSyncJob.count({
      where: {
        entityType: "PROJECT",
        status: { in: ["PENDING", "RETRY", "PROCESSING"] },
      },
    });

    return NextResponse.json({
      success: true,
      queued: projectsToQueue.length,
      ...processed,
      pending,
      message:
        pending > 0
          ? "Project sync batch processed. Run again to continue processing the queue."
          : "All queued project synchronization jobs have been processed.",
    });
  } catch (error) {
    console.error("[Salesforce Project Sync] Endpoint failed:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Project synchronization failed. Check the Next.js server terminal for the detailed error.",
      },
      { status: 502 }
    );
  }
}
