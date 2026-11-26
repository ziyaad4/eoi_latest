import { headers } from "next/headers";

import { auth } from "./auth";
import { prisma } from "./prisma";

export async function getCurrentStaff() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    return null;
  }

  return prisma.staffUser.findFirst({
    where: {
      id: session.user.id,
      isActive: true,
    },
    select: {
      id: true,
      fullName: true,
      image: true,
      role: true,
      additionalRoles: { select: { role: true } },
    },
  }).then((staff) => staff ? {
    ...staff,
    roles: [...new Set([staff.role, ...staff.additionalRoles.map((assignment) => assignment.role)])],
  } : null);
}
