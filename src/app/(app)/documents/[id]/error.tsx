"use client";

import { ScreenError, type ErrorPageProps } from "@/components/screen-error";

export default function DocumentSetError(props: ErrorPageProps) {
  return <ScreenError {...props} title="These documents didn't load" elsewhere={{ href: "/documents", label: "Back to Documents" }} />;
}
