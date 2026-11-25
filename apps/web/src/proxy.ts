import { NextResponse, type NextRequest } from "next/server";

// Keep in sync with SESSION_COOKIE in @wtflo/shared (proxy should not import shared modules).
const SESSION_COOKIE = "wtflo_session";

/**
 * Fast redirect for signed-out visitors. This only checks that a session cookie exists;
 * the API validates it on every request, and the app redirects to /login on any 401.
 */
export function proxy(request: NextRequest) {
  // No landing page for now: "/" goes straight to the app, or to sign in when signed out.
  if (request.nextUrl.pathname === "/") {
    const target = request.cookies.has(SESSION_COOKIE) ? "/app" : "/login";
    return NextResponse.redirect(new URL(target, request.url));
  }
  if (!request.cookies.has(SESSION_COOKIE)) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/app/:path*", "/admin/:path*", "/admin"],
};
