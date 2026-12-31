import { listingPreview } from "@/components/listing";
import { cn } from "@/lib/cn";

// hunt: the shape of postings where there are none to show yet: pulsing while
// the job sites are being asked, still and faint otherwise.

const Bar = ({ className }: { className: string }) => <span className={cn("block h-3 flex-none rounded-full bg-track", className)} />;

const TITLES = ["w-3/5", "w-4/5", "w-1/2", "w-2/3"];

export function SkeletonRows({ count, searching }: { count: number; searching: boolean }) {
  return (
    <div aria-hidden="true" data-skeleton={searching ? "searching" : "still"} className={cn("flex flex-col", searching ? "motion-safe:animate-pulse" : "[mask-image:linear-gradient(to_bottom,black,transparent)]")}>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-start gap-3.5 border-b border-line px-5 py-3.5">
          <span className="h-7 w-12 flex-none rounded-full bg-track" />
          <span className="flex min-w-0 flex-1 flex-col gap-2 pt-1">
            <Bar className={cn("h-3.5", TITLES[index % TITLES.length])} />
            <Bar className="w-2/5" />
            <Bar className="w-1/2" />
          </span>
        </div>
      ))}
    </div>
  );
}

/** Beside the list on wide windows, where the posting that's picked would be. */
export function SkeletonPreview({ searching }: { searching: boolean }) {
  return (
    <div aria-hidden="true" className={cn(listingPreview, "max-lg:hidden", searching ? "motion-safe:animate-pulse" : "opacity-60")}>
      <Bar className="w-40" />
      <Bar className="h-8 w-3/4" />
      <Bar className="w-1/2" />
      <div className="flex gap-2">
        <span className="h-8 w-36 rounded-card bg-track" />
        <span className="h-8 w-16 rounded-card bg-track" />
      </div>
      <div className="mt-3 flex flex-col gap-2.5">
        {["w-full", "w-11/12", "w-full", "w-4/5", "w-2/3"].map((width, index) => (
          <Bar key={index} className={width} />
        ))}
      </div>
    </div>
  );
}
