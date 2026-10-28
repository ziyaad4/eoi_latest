
import StaffHeader from "../../components/StaffHeader";

export const instant = false;

export default function StaffLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <>
      <StaffHeader />
      {children}
    </>
  );
}
