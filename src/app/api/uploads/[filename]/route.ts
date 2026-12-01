import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { ensureUploadsDir } from "@/lib/complaintDb";
import {
  buildRateLimitHeaders,
  checkIpRateLimit,
} from "@/lib/serverRateLimit";

export const runtime = "nodejs";

const SAFE_FILENAME_REGEX = /^[a-f0-9-]{36}\.(jpg|png)$/;

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  const rl = checkIpRateLimit(req, "get-upload", 120, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many media requests. Please slow down." },
      { status: 429, headers: buildRateLimitHeaders(rl) }
    );
  }

  const { filename } = await context.params;
  if (!SAFE_FILENAME_REGEX.test(filename)) {
    return NextResponse.json(
      { error: "Invalid file name." },
      { status: 400, headers: buildRateLimitHeaders(rl) }
    );
  }

  const uploadsRoot = path.resolve(ensureUploadsDir());
  const resolvedPath = path.resolve(uploadsRoot, filename);

  // Defense-in-depth path traversal containment check
  if (!resolvedPath.startsWith(`${uploadsRoot}${path.sep}`)) {
    return NextResponse.json(
      { error: "Invalid file path." },
      { status: 400, headers: buildRateLimitHeaders(rl) }
    );
  }

  try {
    // Reject symlinks and non-regular files to avoid TOCTOU / file disclosure issues
    const stat = fs.lstatSync(resolvedPath);
    if (!stat.isFile() || stat.isSymbolicLink()) {
      return NextResponse.json(
        { error: "Photo not found." },
        { status: 404, headers: buildRateLimitHeaders(rl) }
      );
    }

    const bytes = fs.readFileSync(resolvedPath);
    const contentType = filename.endsWith(".png") ? "image/png" : "image/jpeg";

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cross-Origin-Resource-Policy": "same-origin",
        "Cache-Control": "private, max-age=3600",
        ...buildRateLimitHeaders(rl),
      },
    });
  } catch (err) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: string }).code)
        : "";
    if (code === "ENOENT") {
      return NextResponse.json(
        { error: "Photo not found." },
        { status: 404, headers: buildRateLimitHeaders(rl) }
      );
    }
    return NextResponse.json(
      { error: "Unable to read uploaded photo." },
      { status: 500, headers: buildRateLimitHeaders(rl) }
    );
  }
}
