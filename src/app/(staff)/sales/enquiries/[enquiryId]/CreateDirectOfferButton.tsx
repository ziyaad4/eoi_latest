import { createDirectOfferFromEnquiry } from "../../../allotment/actions";

export default function CreateDirectOfferButton({ enquiryId }: { enquiryId: string }) {
  return (
    <form action={createDirectOfferFromEnquiry.bind(null, enquiryId)}>
      <button
        type="submit"
        className="inline-flex min-h-11 items-center justify-center rounded-xl border border-teal-700 px-4 py-2 text-sm font-semibold text-teal-800 transition hover:bg-teal-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
      >
        Proceed to direct allotment
      </button>
    </form>
  );
}
