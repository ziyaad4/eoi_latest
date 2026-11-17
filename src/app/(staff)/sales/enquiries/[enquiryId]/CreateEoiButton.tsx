import Link from "next/link";

export default function CreateEoiButton({ enquiryId }: { enquiryId: string }) {
  return (
    <Link
      href={`/sales/enquiries/${enquiryId}/eoi`}
      className="inline-flex items-center justify-center rounded-lg bg-blue-700 px-5 py-2.5 font-medium text-white transition hover:bg-blue-800"
    >
      Open Sales EOI Form
    </Link>
  );
}
