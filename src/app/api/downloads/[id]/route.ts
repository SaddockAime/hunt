import { readFile, unlink } from "node:fs/promises";
import path from "node:path";

import { NextResponse } from "next/server";

import { contentDisposition } from "@/lib/file-name";
import { getJob } from "@/lib/jobs/runner";
import { downloadsDir, zipPdfsJob } from "@/lib/jobs/zip-pdfs";
import { route } from "@/lib/route";

const GONE = "That download isn't here any more. Start a new one from Settings → Data and backups.";

/** Hands over a finished "Download all PDFs" zip (E10-5) once, then removes it from the server when it has been read to the end. */
export const GET = route<RouteContext<"/api/downloads/[id]">>(async (_request, { params }) => {
  const { id } = await params;
  const job = await getJob(id);
  const result = job?.type === zipPdfsJob.type && job.status === "DONE" ? zipPdfsJob.result.safeParse(job.result) : null;
  if (!result?.success) return NextResponse.json({ error: GONE }, { status: 404 });

  const file = path.join(await downloadsDir(), result.data.file);
  const zip = await readFile(file).catch(() => null);
  if (!zip) return NextResponse.json({ error: GONE }, { status: 410 });
  // Removed once it has been read to the end, not before: a connection that drops half way keeps the file, so the download can be started again.
  let sent = false;
  // highWaterMark 0: it asks for more only once the reader wants more, so "more" after the last chunk means the last chunk went out.
  const body = new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        if (!sent) {
          sent = true;
          controller.enqueue(new Uint8Array(zip));
          return;
        }
        await unlink(file).catch(() => {});
        controller.close();
      },
    },
    { highWaterMark: 0 },
  );
  return new Response(body, {
    headers: { "content-type": "application/zip", "content-length": String(zip.byteLength), "content-disposition": contentDisposition(result.data.fileName) },
  });
});
