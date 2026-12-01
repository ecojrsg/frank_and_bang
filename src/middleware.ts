// @Author: Jonathan Serna
// @Date:   2026-11-23 21:00:30
// @Last Modified by:   Jonathan Serna
// @Last Modified time: 2026-11-30 23:48:00

/**
 * Next.js middleware refreshing Supabase Auth cookies, guarding app routes,
 * and preserving external host/protocol behind Plesk/Nginx reverse proxies.
 */

import { NextResponse, type NextRequest } from "next/server";

import { createServerClient } from "@supabase/ssr";

const PROTECTED_PREFIXES = ["/menu", "/gacha", "/lab", "/arena"];

/**
 * Build a redirect URL that honors reverse-proxy headers (X-Forwarded-Host / Proto)
 * or NEXT_PUBLIC_APP_URL in production so redirects never leak internal 127.0.0.1/0.0.0.0.
 */
function buildRedirectUrl(request: NextRequest, pathname: string): URL {
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  if (forwardedHost) {
    const forwardedProto =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
    return new URL(pathname, `${forwardedProto}://${forwardedHost}`);
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (process.env.NODE_ENV === "production" && appUrl) {
    try {
      return new URL(pathname, appUrl);
    } catch {
      // Fall back to request URL if NEXT_PUBLIC_APP_URL is malformed.
    }
  }

  const fallbackUrl = request.nextUrl.clone();
  fallbackUrl.pathname = pathname;
  return fallbackUrl;
}

/**
 * Refresh the Supabase session and enforce authentication redirects.
 */
export async function middleware(request: NextRequest): Promise<NextResponse> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const isProtected = PROTECTED_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix)
  );

  if (!user && isProtected) {
    return NextResponse.redirect(buildRedirectUrl(request, "/login"));
  }

  if (user && (pathname === "/login" || pathname === "/")) {
    return NextResponse.redirect(buildRedirectUrl(request, "/menu"));
  }

  return response;
}

export const config = {
  matcher: ["/", "/login", "/menu/:path*", "/gacha/:path*", "/lab/:path*", "/arena/:path*"],
};
