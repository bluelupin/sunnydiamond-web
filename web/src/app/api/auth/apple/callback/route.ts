import { NextResponse } from "next/server";

/** Return URL to register with Apple for web sign-in. */
export async function GET() {
  return NextResponse.json({ ready: true });
}

/** Apple sends a form POST here; login stays disabled until credentials are configured. */
export async function POST() {
  return NextResponse.json(
    { error: "Apple sign-in is not configured yet." },
    { status: 503 },
  );
}
