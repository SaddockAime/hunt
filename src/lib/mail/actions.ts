"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { MailAccountKind } from "@/generated/prisma/enums";
import { action, ActionError } from "@/lib/action";
import { GoogleError } from "@/lib/google/errors";
import { logServerError } from "@/lib/log";
import { applySecretChange, MICROSOFT_CLIENT_SECRET } from "@/lib/secrets";
import { loadSettings, saveSettings } from "@/lib/settings-data";

import { loadMailAccount, mailSecret, recordMailCheck, removeMailAccount, saveImapAccount } from "./account";
import { testImap } from "./imap";
import { forgetMicrosoftToken, testMicrosoft } from "./microsoft";
import { testSmtp } from "./smtp";
import { checkMailboxNow } from "./sync";

// hunt: Settings → Mailbox. Connecting tests the settings first, and reads
// and sends nothing; sending stays the user's own click on each email.

/** Runs `work`, turning a mailbox failure into a message for the user. */
async function mail<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof GoogleError) {
      // What the server itself said stays in the server's log.
      if (error.detail) logServerError("mailbox", new Error(`${error.message} (${error.detail})`));
      throw new ActionError(error.message);
    }
    throw error;
  }
}

/** A server's name: letters, digits, dots and dashes, without "imap://" or a port. */
const host = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Enter the server's name.")
  .max(253)
  .regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/, "Enter only the server's name, like imap.example.com.");
const port = z.number().int().min(1).max(65535);
const GROUPED_APP_PASSWORD = /^[a-z]{4}( [a-z]{4}){3}$/;

/**
 * "Connect" with IMAP and SMTP: signs in to both, and saves the mailbox only
 * if both worked. An empty password keeps the saved one, while the servers
 * and the user name stay as they were.
 */
export const saveMailbox = action(
  z.strictObject({
    email: z.email("Enter your email address.").trim().max(320),
    imapHost: host,
    imapPort: port,
    smtpHost: host,
    smtpPort: port,
    username: z.string().trim().min(1, "Enter the user name, usually your email address.").max(320),
    password: z.string().max(500),
  }),
  async (input, { toast }) => {
    const saved = await loadMailAccount();
    const typed = input.password.trim();
    // The saved password goes only to the servers and user name it was saved
    // for: with any of them changed, it has to be typed again, so nobody at
    // an unlocked browser can have it sent to a server of their own.
    const same =
      saved?.kind === MailAccountKind.IMAP &&
      saved.imapHost === input.imapHost &&
      saved.imapPort === input.imapPort &&
      saved.smtpHost === input.smtpHost &&
      saved.smtpPort === input.smtpPort &&
      saved.username === input.username;
    if (!typed && saved?.kind === MailAccountKind.IMAP && !same) throw new ActionError("Enter the app password again: the server or user name changed.");
    // Google shows its app passwords as four groups of four letters; the spaces aren't part of them.
    const password = typed ? (GROUPED_APP_PASSWORD.test(typed) ? typed.replace(/ /g, "") : typed) : saved && same ? await mail(async () => mailSecret(saved)) : "";
    if (!password) throw new ActionError("Enter the app password.");
    const settings = { ...input, password };
    await mail(() => testImap(settings));
    await mail(() => testSmtp(settings));
    await saveImapAccount(settings);
    forgetMicrosoftToken();
    revalidatePath("/", "layout");
    toast("Mailbox connected. hunt checks it with the inbox, and sends from it when you press Send.");
    return null;
  },
);

/** "Test connection": signs in again, reading and sending nothing. */
export const testMailbox = action(z.object({}), async (_, { toast }) => {
  const account = await loadMailAccount();
  if (!account) throw new ActionError("Connect your mailbox first.");
  await mail(async () => {
    try {
      if (account.kind === MailAccountKind.MICROSOFT) await testMicrosoft();
      else {
        const settings = { imapHost: account.imapHost, imapPort: account.imapPort, smtpHost: account.smtpHost, smtpPort: account.smtpPort, username: account.username, password: mailSecret(account) };
        await testImap(settings);
        await testSmtp(settings);
      }
    } catch (error) {
      if (error instanceof GoogleError) await recordMailCheck({ problem: error.message });
      throw error;
    }
  });
  revalidatePath("/settings");
  toast(account.kind === MailAccountKind.MICROSOFT ? "Microsoft answered: reading and sending work." : "Both servers took the password: reading and sending work.");
  return null;
});

/** "Check now" for the mailbox. */
export const checkMailbox = action(z.object({}), async (_, { toast }) => {
  const result = await mail(() => checkMailboxNow());
  revalidatePath("/", "layout");
  if (!result) toast("Already checking. It'll be done in a moment.");
  else toast(result.kept === 0 ? "Nothing new about your applications." : `${result.kept} new ${result.kept === 1 ? "email" : "emails"} about your applications.`);
  return null;
});

/** "Disconnect": forgets the mailbox and its password or token. Mail already in hunt stays. */
export const disconnectMailbox = action(z.object({}), async (_, { toast }) => {
  await removeMailAccount();
  forgetMicrosoftToken();
  revalidatePath("/", "layout");
  toast("Mailbox disconnected. Its mail stays in hunt.");
  return null;
});

/**
 * Saves the Microsoft app registration: the ID as typed (empty removes it),
 * the secret encrypted, or removed. The secret never comes back to the browser.
 */
export const saveMicrosoftClient = action(
  z.strictObject({
    id: z.string().trim().max(100).optional(),
    secret: z
      .discriminatedUnion("action", [z.object({ action: z.literal("set"), value: z.string().trim().min(1).max(500) }), z.object({ action: z.literal("clear") })])
      .optional(),
  }),
  async ({ id, secret }) => {
    const current = await loadSettings();
    await saveSettings({
      ...(id === undefined ? {} : { microsoftClientId: id || null }),
      ...(secret === undefined ? {} : { microsoftClientSecretEnc: applySecretChange(MICROSOFT_CLIENT_SECRET, current.microsoftClientSecretEnc, secret) }),
    });
    forgetMicrosoftToken();
    revalidatePath("/settings");
    return null;
  },
);
