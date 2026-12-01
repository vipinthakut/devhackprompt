import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { ensureUploadsDir } from "@/lib/complaintDb";

export const runtime = "nodejs";

const SAFE_FILENAME_REGEX = /^[a-f0-9-]{36}\.(jpg|png)$/;

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  if (!SAFE_FILENAME_REGEX.test(filename)) {
    return NextResponse.json({ error: "Invalid file name." }, { status: 400 });
  }

  const uploadsDir = ensureUploadsDir();
  const fullPath = path.join(uploadsDir, filename);

  if (!fs.existsSync(fullPath)) {
    return NextResponse.json({ error: "Photo not found." }, { status: 404 });
  }

  const bytes = fs.readFileSync(fullPath);
  const contentType = filename.endsWith(".png") ? "image/png" : "image/jpeg";

  return new NextResponse(bytes, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
