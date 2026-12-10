import { appliedCsv, appliedFileName, loadApplied } from "@/lib/applied-list";
import { contentDisposition } from "@/lib/file-name";
import { route } from "@/lib/route";
import { userTimeZone } from "@/lib/time-zone";

/** hunt: downloads "where I applied" as a CSV: every application the user sent, the latest first. */
export const GET = route(async () => {
  const rows = await loadApplied(await userTimeZone());
  return new Response(appliedCsv(rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": contentDisposition(appliedFileName()),
    },
  });
});
