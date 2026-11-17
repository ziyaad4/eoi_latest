import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getBookingKycContext } from "@/src/lib/allotment/customer-booking";
import BookingKycClient from "./BookingKycClient";

export const instant = false;

export default async function CustomerBookingKycPage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{32,100}$/.test(token)) notFound();
  const context = await getBookingKycContext(token);
  if (!context) notFound();
  return <BookingKycClient token={token} offerNumber={context.offerNumber} projectName={context.projectName} applicants={context.applicants} />;
}
