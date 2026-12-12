/** Sign-in errors (PRD AUTH-4), shared by the form and the action. */
export const loginMessages = {
  empty: "Enter your password.",
  wrong: "That's not the password set on the server. Try again.",
  // hunt: two-step sign-in.
  needCode: "Enter the 6-digit code from your authenticator app, or a recovery code.",
  twoStepUnreadable:
    "Two-step sign-in's saved settings can't be read, so hunt can't check a code and won't sign anyone in. Resetting the password, as described under “Forgot your password?”, clears it.",
  wrongCode: "That code didn't work. Codes change every 30 seconds and work once; try the one shown now, or a recovery code.",
};
