import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getBookingKycContext } from "@/src/lib/allotment/customer-booking";
import EsignClient from "./EsignClient";

export const instant = false;

export default async function CustomerBookingSignPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ return?: string }>;
}) {
  await connection();
  const { token } = await params;
  const query = await searchParams;
  if (!/^[A-Za-z0-9_-]{32,100}$/.test(token)) notFound();
  const context = await getBookingKycContext(token);
  if (!context) notFound();
  const providerConfigured = Boolean(process.env.ESIGN_API_URL && process.env.ESIGN_API_KEY && process.env.ESIGN_WEBHOOK_SECRET);
  return (
    <EsignClient
      token={token}
      offerNumber={context.offerNumber}
      projectName={context.projectName}
      applicants={context.applicants}
      returned={query.return === "1"}
      providerConfigured={providerConfigured}
    />
  );
}
