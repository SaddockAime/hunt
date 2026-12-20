"use client";

import { ScreenError, type ErrorPageProps } from "@/components/screen-error";

export default function DocumentsError(props: ErrorPageProps) {
  return <ScreenError {...props} title="Documents didn't load" />;
}
