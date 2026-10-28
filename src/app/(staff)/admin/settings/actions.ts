"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { prisma } from "../../../../lib/prisma";

const amountPattern = /^\d{1,10}(?:\.\d{1,2})?$/;

export async function updateProjectEoiAmount(formData: FormData) {
  const staff = await getCurrentStaff();

  if (!staff || !can(staff.role, "settings:manage")) {
    throw new Error("You do not have permission to manage settings.");
  }

  const projectId = formData.get("projectId");
  const amount = formData.get("eoiAmount");

  if (
    typeof projectId !== "string" ||
    !projectId.trim() ||
    typeof amount !== "string" ||
    !amountPattern.test(amount)
  ) {
    redirect("/admin/settings?error=invalid-amount");
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });

  if (!project) {
    redirect("/admin/settings?error=project-not-found");
  }

  try {
    await prisma.project.update({
      where: { id: project.id },
      data: { eoiAmount: amount },
    });
  } catch (error) {
    console.error("Project EOI amount update failed:", error);
    redirect("/admin/settings?error=save-failed");
  }

  revalidatePath("/admin/settings");
  revalidatePath("/admin/projects");
  redirect("/admin/settings?success=eoi-amount");
}
