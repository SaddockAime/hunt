/**
 * hunt: a centred dialog that fills the screen on a phone, for the sessions
 * used one item at a time (Apply, Quick review). Added to the dialog's own
 * classes, after its desktop layout.
 */
export const PHONE_SHEET =
  "max-md:inset-0 max-md:h-dvh max-md:max-h-none max-md:w-full max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none max-md:border-0 max-md:p-4 max-md:pt-[calc(16px+env(safe-area-inset-top))]";

/**
 * Its row of buttons: kept at the bottom of the screen on a phone, within
 * thumb's reach, with touch targets of at least 44 px wherever a finger is
 * the pointer.
 */
export const PHONE_ACTIONS =
  "max-md:sticky max-md:bottom-0 max-md:z-10 max-md:-mx-4 max-md:mt-auto max-md:bg-card max-md:px-4 max-md:pb-[calc(12px+env(safe-area-inset-bottom))] pointer-coarse:[&>*]:min-h-11";

/** Keyboard hints on buttons: of no use where there's no keyboard. */
export const KEY_HINT = "ml-1 rounded border border-current/30 px-1 font-sans text-[11px] leading-4 opacity-70 pointer-coarse:hidden";
