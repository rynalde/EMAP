import { NextResponse, type NextRequest } from "next/server";
import { safeNext, SIGNUP_CLOSED } from "@/lib/auth";
import { createClient, landing } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));
  const errorDesc = searchParams.get("error_description") ?? "";

  if (!code) {
    const erro = errorDesc.includes(SIGNUP_CLOSED)
      ? "cadastro-fechado"
      : "oauth";
    return NextResponse.redirect(new URL(`/login?erro=${erro}`, request.url));
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    console.error("Falha no callback OAuth.", error.code, error.message);
    return NextResponse.redirect(new URL("/login?erro=oauth", request.url));
  }

  const dest = await landing(supabase, data.user?.id, next);
  return NextResponse.redirect(new URL(dest, request.url));
}
