import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function resolveBackendBaseUrl(): string {
  const raw = (process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:4000").trim();
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return withScheme.replace(/\/+$/, "");
}

async function proxyToBackend(req: NextRequest) {
  const targetUrl = `${resolveBackendBaseUrl()}${req.nextUrl.pathname}${req.nextUrl.search}`;

  const forwardHeaders = new Headers();
  const headerKeys = [
    "x-razorpay-signature",
    "x-razorpay-event-id",
    "accept",
    "content-type",
    "cookie",
    "origin",
    "referer",
    "user-agent",
    "x-csrf-token",
    "x-forwarded-for",
    "x-forwarded-host",
    "x-forwarded-proto",
  ];
  for (const key of headerKeys) {
    const val = req.headers.get(key);
    if (val) {
      forwardHeaders.set(key, val);
    }
  }

  const hasBody = !["GET", "HEAD"].includes(req.method);
  const body = hasBody ? await req.arrayBuffer() : undefined;

  try {
    const upstreamRes = await fetch(targetUrl, {
      method: req.method,
      headers: forwardHeaders,
      body: body && body.byteLength > 0 ? body : undefined,
      cache: "no-store",
      redirect: "manual",
    });

    const responseHeaders = new Headers();
    const contentType = upstreamRes.headers.get("content-type");
    if (contentType) {
      responseHeaders.set("content-type", contentType);
    }
    const cacheControl = upstreamRes.headers.get("cache-control");
    if (cacheControl) {
      responseHeaders.set("cache-control", cacheControl);
    }

    const setCookies =
      typeof upstreamRes.headers.getSetCookie === "function"
        ? upstreamRes.headers.getSetCookie()
        : [];
    for (const cookieLine of setCookies) {
      responseHeaders.append("set-cookie", cookieLine);
    }

    // Stream private downloads through both hops without buffering a 100 MB response.
    if (req.nextUrl.pathname.startsWith("/api/files/")) {
      responseHeaders.set("X-Content-Type-Options", "nosniff");
      responseHeaders.set("Cache-Control", "private, no-store");
    }
    return new NextResponse(upstreamRes.body, {
      status: upstreamRes.status,
      headers: responseHeaders,
    });
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "BACKEND_UNAVAILABLE",
          message: "ToolNest workspace backend service is currently unavailable.",
        },
      },
      { status: 502 }
    );
  }
}

export async function GET(req: NextRequest) {
  return proxyToBackend(req);
}
export async function POST(req: NextRequest) {
  return proxyToBackend(req);
}
export async function PUT(req: NextRequest) {
  return proxyToBackend(req);
}
export async function PATCH(req: NextRequest) {
  return proxyToBackend(req);
}
export async function DELETE(req: NextRequest) {
  return proxyToBackend(req);
}
export async function OPTIONS(req: NextRequest) {
  return proxyToBackend(req);
}
