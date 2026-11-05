import { NextResponse } from "next/server";

type PostalOffice = {
  District?: string;
  State?: string;
};

type PostalApiResponse = {
  Status?: string;
  Message?: string;
  PostOffice?: PostalOffice[] | null;
};

type RouteParams = {
  params: Promise<{ pincode: string }>;
};

export async function GET(
  _request: Request,
  { params }: RouteParams
) {
  const { pincode } = await params;

  if (!/^\d{6}$/.test(pincode)) {
    return NextResponse.json(
      { message: "Enter a valid 6-digit PIN code." },
      { status: 400 }
    );
  }

  try {
    const response = await fetch(
      `https://api.postalpincode.in/pincode/${pincode}`,
      {
        next: { revalidate: 86400 },
        signal: AbortSignal.timeout(5000),
      }
    );

    if (!response.ok) {
      return NextResponse.json(
        { message: "PIN code service is temporarily unavailable." },
        { status: 502 }
      );
    }

    const result = (await response.json()) as PostalApiResponse[];
    const postalData = result[0];

    if (
      postalData?.Status !== "Success" ||
      !postalData.PostOffice?.length
    ) {
      return NextResponse.json(
        { message: "No post office found for this PIN code." },
        { status: 404 }
      );
    }

    const offices = postalData.PostOffice;
    const firstOffice = offices[0];
    const districts = [...new Set(
      offices
        .map((office) => office.District?.trim())
        .filter((value): value is string => Boolean(value))
    )];
    const states = [...new Set(
      offices
        .map((office) => office.State?.trim())
        .filter((value): value is string => Boolean(value))
    )];

    if (!firstOffice.District || !firstOffice.State) {
      return NextResponse.json(
        { message: "District or State information is unavailable for this PIN code." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      city: firstOffice.District,
      state: firstOffice.State,
      districts,
      states,
      message: postalData.Message ?? "PIN code found.",
    });
  } catch (error) {
    console.error("Postal PIN lookup error:", error);

    return NextResponse.json(
      { message: "Unable to look up this PIN code right now. You can enter City and State manually." },
      { status: 502 }
    );
  }
}
