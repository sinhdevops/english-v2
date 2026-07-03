import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createClient();
    const { error } = await supabase.from("levels").select("id", { count: "exact", head: true });
    return NextResponse.json({ ok: true, db: !error });
  } catch {
    return NextResponse.json({ ok: true, db: false });
  }
}
