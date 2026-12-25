import { NextResponse } from "next/server";
import { allowPublic, tooMany } from "@/lib/guard";
import { eventDigest, eventPage } from "@/lib/server/events";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/*
 * GET /api/events?page=N: pool transactions as the chain shows them, 100 per page, the same for every visitor.
 * GET /api/events?digest=N: one number over the first N transactions, for a browser that read the chain itself and wants to compare.
 */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "events", 240, 6000))) return tooMany();
  const digest = new URL(request.url).searchParams.get("digest");
  if (digest !== null) {
    if (!/^\d{1,5}$/.test(digest)) return NextResponse.json({ error: "Bad number." }, { status: 400 });
    return NextResponse.json(await eventDigest(Number(digest)), { headers: { "cache-control": "no-store" } });
  }
  const text = new URL(request.url).searchParams.get("page") ?? "0";
  if (!/^\d{1,4}$/.test(text)) return NextResponse.json({ error: "Bad page." }, { status: 400 });
  return NextResponse.json(await eventPage(Number(text)), { headers: { "cache-control": "no-store" } });
}
