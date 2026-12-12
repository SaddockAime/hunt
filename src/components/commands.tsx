/**
 * hunt: commands to run in a terminal, one a line, as a block that wraps on
 * a narrow screen instead of pushing the page wider.
 */
export function Commands({ lines, label }: { lines: readonly string[]; label: string }) {
  return (
    <pre aria-label={label} className="rounded-control border border-line bg-card px-3 py-2 font-mono text-label leading-[1.7] break-all whitespace-pre-wrap text-ink">
      {lines.join("\n")}
    </pre>
  );
}
