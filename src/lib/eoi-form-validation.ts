
export type EoiOptionalFields = {
  alternateEmail: string;
  alternateMobile: string;
  unitTypeId: string;
};

export function validateEoiOptionalFields(
  emailValue: FormDataEntryValue | null,
  mobileValue: FormDataEntryValue | null,
  unitTypeValue: FormDataEntryValue | null,
): EoiOptionalFields | null {
  const alternateEmail =
    typeof emailValue === "string" ? emailValue.trim() : "";

  const alternateMobile =
    typeof mobileValue === "string" ? mobileValue.replace(/\s+/g, "") : "";

  const unitTypeId =
    typeof unitTypeValue === "string" ? unitTypeValue.trim() : "";

  if (
    !unitTypeId ||
    unitTypeId.length > 191 ||
    (alternateEmail &&
      (alternateEmail.length > 191 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(alternateEmail))) ||
    (alternateMobile && !/^\+?[0-9]{10,15}$/.test(alternateMobile))
  ) {
    return null;
  }

  return { alternateEmail, alternateMobile, unitTypeId };
}
