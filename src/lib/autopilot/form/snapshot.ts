import { z } from "zod";

// hunt: what the desktop app reads from an employer's page (desktop/src/form-service.ts), checked
// before anything is decided from it. The desktop app only reads, fills and clicks; every decision is
// made here, on the server.

const optionSchema = z.object({ value: z.string().max(500), label: z.string().max(500) });

const controlSchema = z.object({
  /** The desktop app's handle on the control, to fill it later. */
  ref: z.string().max(40),
  /** "combo": a box to type in that offers a list to pick from, as Greenhouse's questions are. */
  kind: z.enum(["text", "email", "tel", "url", "textarea", "select", "combo", "radio", "checkbox", "file", "other"]),
  name: z.string().max(300).catch(""),
  id: z.string().max(300).catch(""),
  autocomplete: z.string().max(100).catch(""),
  /** The question as the page labels it. */
  label: z.string().max(1000).catch(""),
  required: z.boolean().catch(false),
  /** A select's, combo's or radio group's choices; a radio group is one control. A combo that only lists places as they're typed has none. */
  options: z.array(optionSchema).max(300).catch([]),
  value: z.string().max(20_000).catch(""),
  visible: z.boolean().catch(true),
});
export type FormControl = z.infer<typeof controlSchema>;

export const snapshotSchema = z.object({
  url: z.string().max(4000),
  status: z.number().int().catch(0),
  /** The page's visible text, its start only. */
  text: z.string().max(20_000).catch(""),
  controls: z.array(controlSchema).max(400),
  /** A robot check shown for the user to do: reCAPTCHA, hCaptcha, Turnstile or Arkose. An invisible one, which only scores the visit, isn't. */
  captcha: z.boolean(),
  /** A password box: the page wants a sign-in or an account. */
  password: z.boolean(),
  /** The form sits in a frame of another site, which autopilot doesn't reach. */
  framedForm: z.boolean().catch(false),
  /** The page has a button to submit the form. */
  submit: z.boolean().catch(false),
});
export type PageSnapshot = z.infer<typeof snapshotSchema>;
