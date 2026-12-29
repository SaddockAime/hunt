import "server-only";

import { runAs } from "@/lib/current-user";
import { logServerError } from "@/lib/log";
import { prisma } from "@/lib/prisma";

/** Does `work` as each account in turn, for start-up and the schedules. One failing doesn't stop the others. */
export async function forEachUser(where: string, work: (userId: string) => Promise<unknown>): Promise<void> {
  const users = await prisma.user.findMany({ where: { disabledAt: null }, select: { id: true }, orderBy: { createdAt: "asc" } });
  for (const { id } of users) {
    try {
      await runAs(id, () => work(id));
    } catch (error) {
      logServerError(where, error);
    }
  }
}
