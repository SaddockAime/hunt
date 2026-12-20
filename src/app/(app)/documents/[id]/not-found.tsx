import Link from "next/link";

import { ScreenMessage } from "@/components/screen-message";
import { buttonClassName } from "@/components/ui/button";

/** A set of documents that doesn't exist, e.g. one that was deleted. */
export default function DocumentSetNotFound() {
  return (
    <ScreenMessage
      title="We couldn't find that set"
      actions={
        <Link href="/documents" className={buttonClassName("primary", "md", "hover:text-on-primary")}>
          Back to Documents
        </Link>
      }
    >
      <p>It may have been deleted, or the link is incomplete. Your other sets are all still there.</p>
    </ScreenMessage>
  );
}
