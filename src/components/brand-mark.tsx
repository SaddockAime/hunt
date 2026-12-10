import { cn } from "@/lib/cn";

/** hunt's "h" mark, as in src/app/icon.svg, in the primary colours, so it turns light in the dark scheme. Decorative: put the name next to it. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn("size-8 shrink-0", className)}>
      <rect width="64" height="64" rx="14.08" className="fill-primary" />
      <path className="fill-on-primary" d="M19 13h8.5v13.2c2.3-2.7 5.5-4.1 9.2-4.1 6.9 0 10.3 4.4 10.3 11.6V51h-8.5V35.6c0-3.8-1.7-5.8-5-5.8-3.8 0-6 2.7-6 7.3V51H19Z" />
    </svg>
  );
}
