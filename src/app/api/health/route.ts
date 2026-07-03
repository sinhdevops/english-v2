import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createClient();
    // A real (non-head) select: a `head: true` request does not surface a
    // missing-table (PGRST205) error, so it would falsely report db:true
    // against an unmigrated database. limit(1) keeps it cheap.
    const { error } = await supabase.from("levels").select("id").limit(1);
    return NextResponse.json({ ok: true, db: !error, ...(error ? { dbError: error.code } : {}) });
  } catch {
    return NextResponse.json({ ok: true, db: false });
  }
}
