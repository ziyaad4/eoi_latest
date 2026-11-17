import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { prisma } from "@/src/lib/prisma";
import { requireProjectPermission } from "@/src/lib/allotment/policy";

export async function GET(_request: Request, { params }: { params: Promise<{ documentId: string }> }) {
  const staff = await getCurrentStaff();
  if (!staff || !["SITE_HEAD", "RSH", "ADMIN"].includes(staff.role)) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  const { documentId } = await params;
  const document = await prisma.kycDocument.findUnique({
    where: { id: documentId },
    select: {
      storageKey: true, originalName: true, mimeType: true,
      applicant: { select: { offer: { select: { projectId: true } } } },
    },
  });
  if (!document) return NextResponse.json({ error: "Document not found." }, { status: 404 });
  try {
    await requireProjectPermission(staff, document.applicant.offer.projectId, "kyc:manual:review");
  } catch {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  try {
    let bytes: Uint8Array;
    if (process.env.NODE_ENV === "production") {
      const endpoint = process.env.KYC_STORAGE_DOWNLOAD_API_URL;
      const apiKey = process.env.KYC_STORAGE_API_KEY;
      if (!endpoint || !apiKey) return NextResponse.json({ error: "Private document viewing is not configured." }, { status: 503 });
      const url = new URL(endpoint);
      url.searchParams.set("key", document.storageKey);
      const response = await fetch(url, {
        headers: { authorization: `Bearer ${apiKey}` },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) return NextResponse.json({ error: "Could not retrieve the private document." }, { status: 502 });
      bytes = new Uint8Array(await response.arrayBuffer());
    } else {
      const localPath = path.join(process.cwd(), "private-data", "kyc", path.basename(document.storageKey));
      bytes = await readFile(localPath);
    }
    const safeName = document.originalName.replace(/["\\\r\n]/g, "_");
    return new Response(Buffer.from(bytes), {
      headers: {
        "content-type": document.mimeType,
        "content-disposition": `inline; filename="${safeName}"`,
        "cache-control": "private, no-store, max-age=0",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Private KYC document retrieval failed:", error);
    return NextResponse.json({ error: "Could not retrieve the private document." }, { status: 502 });
  }
}
