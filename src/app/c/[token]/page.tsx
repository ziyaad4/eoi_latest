import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getBookingLinkContext } from "@/src/lib/allotment/customer-booking";
import BookingJourneyClient from "./BookingJourneyClient";

export const instant = false;

export default async function CustomerBookingPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  await connection();
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{32,100}$/.test(token)) notFound();
  const context = await getBookingLinkContext(token);
  if (!context) notFound();
  return <BookingJourneyClient token={token} context={context} />;
}
