import Link from "next/link";

export default function CreateEoiButton({ enquiryId }: { enquiryId: string }) {
  return (
    <Link
      href={`/sales/enquiries/${enquiryId}/eoi`}
      className="btn"
    >
      Open Sales EOI Form
    </Link>
  );
}
