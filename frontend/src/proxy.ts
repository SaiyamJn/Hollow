import { NextResponse, type NextRequest } from "next/server";

// `hollow-in` only says that this browser has signed in, so the right page is
// sent first. The session itself lives in the browser and the API checks it.
export function proxy(request: NextRequest) {
  if (request.cookies.has("hollow-in")) return NextResponse.next();
  const { pathname, search } = request.nextUrl;
  if (pathname === "/") return NextResponse.rewrite(new URL("/welcome", request.url));
  const login = new URL("/login", request.url);
  login.searchParams.set("next", pathname + search);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: [
    "/",
    "/notebooks/:path*",
    "/quick-notes",
    "/tasks",
    "/calendar",
    "/recycle-bin",
    "/settings",
  ],
};
