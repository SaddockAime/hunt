import type { Metadata } from "next";

import { loadApplyQueue } from "@/lib/apply-queue";

import { ApplyScreen } from "./apply-screen";

export const metadata: Metadata = { title: "To apply" };

/** hunt: To apply. The approved drafts waiting to go out, to send one after another; hunt sends none of them. */
export default async function ApplyPage() {
  return <ApplyScreen queue={await loadApplyQueue()} />;
}
