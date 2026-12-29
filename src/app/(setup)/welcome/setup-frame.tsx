"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import { BrandMark } from "@/components/brand-mark";
import { Button, buttonClassName } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { SETUP_RAIL, SETUP_STEPS, setupHref, type SetupStep } from "@/lib/setup-guide";

import { saveSetupGuide } from "./actions";

/**
 * The setup guide's page: the steps, the step on screen, and on the CV step a
 * way on. Each step is remembered as it opens; "Leave setup" finishes the
 * guide.
 */
export function SetupFrame({
  step,
  title,
  lead,
  complete = false,
  children,
}: {
  step: SetupStep;
  title: string;
  lead?: ReactNode;
  /** The CV step has a name, so the guide can go on rather than skip it. */
  complete?: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  useEffect(() => {
    void saveSetupGuide({ step, finished: false });
  }, [step]);

  const leave = async () => {
    await saveSetupGuide({ step, finished: true });
    router.push("/");
  };
  const at = SETUP_STEPS.indexOf(step);

  return (
    <div className="mx-auto flex max-w-[820px] flex-col gap-8 px-4 py-8 sm:px-8">
      <header className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <BrandMark className="size-8" />
          <span className="font-serif text-[22px] font-medium">hunt</span>
        </div>
        <Button variant="text" size="sm" onClick={() => void leave()}>
          Leave setup
        </Button>
      </header>

      {step !== "start" && (
        <nav aria-label="Setup steps">
          <ol className="flex flex-wrap gap-x-1 gap-y-2">
            {SETUP_RAIL.map((entry, index) => (
              <li key={entry.step}>
                <Link
                  href={setupHref(entry.step)}
                  aria-current={entry.step === step ? "step" : undefined}
                  className={cn(
                    "flex items-center gap-2 rounded-full py-1.5 pr-3.5 pl-1.5 text-meta text-muted hover:bg-hover hover:text-ink",
                    entry.step === step && "bg-selected font-medium text-ink hover:bg-selected",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "grid size-6 place-items-center rounded-full border border-line-strong text-xs tabular-nums",
                      SETUP_STEPS.indexOf(entry.step) < at && "border-primary bg-primary text-on-primary",
                      entry.step === step && "border-ink",
                    )}
                  >
                    {index + 1}
                  </span>
                  {entry.name}
                </Link>
              </li>
            ))}
          </ol>
        </nav>
      )}

      <main id="main" className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="font-serif text-[34px] leading-tight font-medium tracking-[-0.01em]">{title}</h1>
          {lead && <div className="max-w-[640px] text-[15px] leading-relaxed text-pretty text-muted">{lead}</div>}
        </div>
        {children}
      </main>

      {step === "profile" && (
        <footer className="flex items-center justify-end border-t border-line pt-5">
          <Link href={setupHref("jobs")} className={buttonClassName(complete ? "primary" : "secondary", "md", complete ? "hover:text-on-primary" : "")}>
            {complete ? "Continue →" : "Skip this step →"}
          </Link>
        </footer>
      )}
    </div>
  );
}
