import type { Metadata } from "next";

import { isAiConfigured } from "@/lib/ai/config";
import { loadApplyQueue } from "@/lib/apply-queue";
import { loadAutopilotStates } from "@/lib/autopilot/data";
import { googleConnection } from "@/lib/google/account";
import { sendingRoute } from "@/lib/mail/route";
import { applicationSender } from "@/lib/mail/sender";

import { ApplyScreen } from "./apply-screen";

export const metadata: Metadata = { title: "To apply" };

/** hunt: To apply. The approved drafts waiting to go out, to send one after another; nothing goes out without the user's click, or autopilot's once they turned it on. */
export default async function ApplyPage() {
  const [queue, aiReady, google, route] = await Promise.all([loadApplyQueue(), isAiConfigured(), googleConnection(), sendingRoute()]);
  const autopilot = await loadAutopilotStates(queue);
  // Who an email goes out as; nothing when it can't go out from hunt, and the session offers the mail app instead.
  const senderFor = (name: string) => {
    const sender = applicationSender(name, route, google);
    return sender.from ? sender : null;
  };
  const senders = Object.fromEntries(queue.ready.map((item) => [item.id, senderFor(item.basics.name)]));
  return <ApplyScreen queue={queue} aiReady={aiReady} senders={senders} autopilot={autopilot.on || Object.keys(autopilot.states).length > 0 ? autopilot : null} />;
}
