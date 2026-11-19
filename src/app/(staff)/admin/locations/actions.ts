"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentStaff } from "../../../../lib/current-staff";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { prisma } from "../../../../lib/prisma";

async function requireLocationPermission() {
  const staff = await getCurrentStaff();

  if (!staff || !(await hasEffectivePermission({
    staffId: staff.id,
    permission: "locations:manage",
  }))) {
    throw new Error("You do not have permission to manage locations.");
  }
}
export async function createLocation(formData: FormData) {
  await requireLocationPermission();

  const name = String(formData.get("name") ?? "").trim();
  const city = String(formData.get("city") ?? "").trim();
  const state = String(formData.get("state") ?? "").trim();

  if (!name || !city || !state) {
    redirect("/admin/locations?error=missing-fields");
  }

  if (name.length > 191 || city.length > 100 || state.length > 100) {
    redirect("/admin/locations?error=invalid-length");
  }

  try {
    await prisma.interestedLocation.create({
      data: {
        name,
        city,
        state,
      },
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      redirect("/admin/locations?error=duplicate");
    }

    throw error;
  }

  revalidatePath("/admin/locations");
  redirect("/admin/locations?success=created");
}

export async function updateLocation(formData: FormData) {
  await requireLocationPermission();

  const id = String(formData.get("id") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const city = String(formData.get("city") ?? "").trim();
  const state = String(formData.get("state") ?? "").trim();

  if (!id || !name || !city || !state) {
    redirect("/admin/locations?error=missing-fields");
  }

  if (name.length > 191 || city.length > 100 || state.length > 100) {
    redirect("/admin/locations?error=invalid-length");
  }

  const existingLocation = await prisma.interestedLocation.findUnique({
    where: { id },
    select: { id: true },
  });

  if (!existingLocation) {
    redirect("/admin/locations?error=not-found");
  }

  try {
    await prisma.interestedLocation.update({
      where: { id },
      data: { name, city, state },
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      redirect("/admin/locations?error=duplicate");
    }

    throw error;
  }

  revalidatePath("/admin/locations");
  redirect("/admin/locations?success=updated");
}

export async function deactivateLocation(formData: FormData) {
  await requireLocationPermission();

  const id = String(formData.get("id") ?? "").trim();

  if (!id) {
    redirect("/admin/locations?error=not-found");
  }

  const existingLocation = await prisma.interestedLocation.findUnique({
    where: { id },
    select: { id: true, isActive: true },
  });

  if (!existingLocation) {
    redirect("/admin/locations?error=not-found");
  }

  if (!existingLocation.isActive) {
    redirect("/admin/locations?error=already-inactive");
  }

  await prisma.interestedLocation.update({
    where: { id },
    data: { isActive: false },
  });

  revalidatePath("/admin/locations");
  revalidatePath("/sales");
  redirect("/admin/locations?success=deactivated");
}