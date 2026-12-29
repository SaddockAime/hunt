import Link from "next/link";

import type { AiProvider } from "@/generated/prisma/enums";
import { providerOption } from "@/lib/ai/provider-options";
import { cn } from "@/lib/cn";

type Flow = { title: string; text: string; leaves: boolean };

function flowsFor(provider: AiProvider): { lead: string; flows: Flow[] } {
  const option = providerOption(provider);
  const to = option.vendor ?? "your AI server";
  return {
    lead: option.vendor
      ? `With ${option.vendor} chosen, here's what leaves this server, and when. How long it's kept depends on your account with ${option.vendor}.`
      : "With this server chosen, here's what leaves hunt's, and when. How long it's kept is up to whoever runs it.",
    flows: [
      { title: "Your profile and the posting", text: `Sent to ${to} when it tailors a resume or letter, or scores a posting. Your contact details stay here; the notes on an application are never sent.`, leaves: true },
      { title: "A resume you import", text: `Sent whole to ${to}, contact details included, to read it into your profile.`, leaves: true },
      { title: "A reply you paste", text: `Sent to ${to} when you press “Read it for me”.`, leaves: true },
      { title: "Your password and keys", text: "Never. Keys are stored encrypted here and sent only to their own service.", leaves: false },
      { title: "Your applications and notes", text: "Stay in your database. Exports are files you download.", leaves: false },
    ],
  };
}

/**
 * "Where your data goes" (E34-4, design 9a): beside the AI section, each
 * flow of data for the saved provider, warning when it leaves the
 * server and success when it stays.
 */
export function AiDataFlows({ provider }: { provider: AiProvider }) {
  const { lead, flows } = flowsFor(provider);
  return (
    <section aria-labelledby="data-flows-title" className="flex flex-col gap-4 rounded-card bg-input px-6 py-5">
      <div className="flex flex-col gap-1">
        <h2 id="data-flows-title" className="text-[15px] font-medium">
          Where your data goes
        </h2>
        <p className="text-label text-pretty text-muted">{lead}</p>
      </div>
      <ul className="flex flex-col">
        {flows.map((flow) => (
          <li key={flow.title} className="flex gap-2.5 border-t border-line py-3">
            <span aria-hidden="true" className={cn("mt-[7px] size-[7px] flex-none rounded-full", flow.leaves ? "bg-warning" : "bg-success")} />
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">
                {flow.title}
                <span className="sr-only">{flow.leaves ? ", leaves this server" : ", stays here"}</span>
              </span>
              <span className="text-label text-pretty text-muted">{flow.text}</span>
            </span>
          </li>
        ))}
      </ul>
      <Link href="/privacy" className="self-start text-label underline underline-offset-2">
        Read the privacy page
      </Link>
    </section>
  );
}
