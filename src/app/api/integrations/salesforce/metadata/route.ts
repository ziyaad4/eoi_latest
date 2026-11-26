import { NextResponse } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasStaffRole } from "@/src/lib/permissions";
import { salesforceApiJson, salesforceApiPath } from "@/src/lib/integrations/salesforce/api-client";

type SalesforceObjectInfo = {
  name?: string;
  label?: string;
  labelPlural?: string;
  custom?: boolean;
  queryable?: boolean;
  createable?: boolean;
  updateable?: boolean;
  searchable?: boolean;
};

type SalesforceDescribeField = {
  name?: string;
  label?: string;
  type?: string;
  length?: number;
  precision?: number;
  scale?: number;
  nillable?: boolean;
  createable?: boolean;
  updateable?: boolean;
  calculated?: boolean;
  referenceTo?: string[];
};

type SalesforceDescribe = {
  name?: string;
  label?: string;
  fields?: SalesforceDescribeField[];
};

function isValidObjectName(value: string): boolean {
  return /^[A-Za-z][A-Za-z0-9_]*$/.test(value);
}

export async function GET(request: Request) {
  const staff = await getCurrentStaff();

  if (!staff) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!hasStaffRole(staff, "ADMIN")) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const objectName = new URL(request.url).searchParams.get("object")?.trim();

    const globalDescribe = await salesforceApiJson<{ sobjects?: SalesforceObjectInfo[] }>(
      salesforceApiPath("/sobjects/")
    );

    const objects = (globalDescribe.sobjects ?? [])
      .filter((item) => item.name && item.queryable)
      .map((item) => ({
        name: item.name,
        label: item.label,
        labelPlural: item.labelPlural,
        custom: Boolean(item.custom),
        queryable: Boolean(item.queryable),
        createable: Boolean(item.createable),
        updateable: Boolean(item.updateable),
        searchable: Boolean(item.searchable),
      }))
      .sort((a, b) => (a.label ?? a.name ?? "").localeCompare(b.label ?? b.name ?? ""));

    if (!objectName) {
      return NextResponse.json({
        success: true,
        mode: "objects",
        objects,
        checkedAt: new Date().toISOString(),
      });
    }

    if (!isValidObjectName(objectName)) {
      return NextResponse.json({ error: "Invalid Salesforce object name." }, { status: 400 });
    }

    const target = objects.find((item) => item.name === objectName);
    if (!target) {
      return NextResponse.json({ error: "Object is not available or queryable." }, { status: 404 });
    }

    const describe = await salesforceApiJson<SalesforceDescribe>(
      salesforceApiPath(`/sobjects/${encodeURIComponent(objectName)}/describe`)
    );

    const fields = (describe.fields ?? []).map((field) => ({
      name: field.name,
      label: field.label,
      type: field.type,
      length: field.length,
      precision: field.precision,
      scale: field.scale,
      nillable: field.nillable,
      createable: field.createable,
      updateable: field.updateable,
      calculated: field.calculated,
      referenceTo: field.referenceTo,
    }));

    return NextResponse.json({
      success: true,
      mode: "describe",
      object: { name: describe.name ?? target.name, label: describe.label ?? target.label },
      fields,
      checkedAt: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Salesforce metadata request failed.";
    return NextResponse.json({ success: false, message, checkedAt: new Date().toISOString() }, { status: 502 });
  }
}
