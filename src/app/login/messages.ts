/** Sign-in errors (PRD AUTH-4), shared by the form and the action. */
export const loginMessages = {
  empty: "Enter your email and password.",
  wrong: "That email and password don't match an account. Try again.",
  off: "This account has been turned off. Ask whoever runs this copy of hunt.",
  needCode: "Enter the 6-digit code from your authenticator app, or a recovery code.",
  twoStepUnreadable:
    "Two-step sign-in's saved settings can't be read, so hunt can't check a code. Choose a new password with “Forgot your password?”, which clears it.",
  wrongCode: "That code didn't work. Codes change every 30 seconds and work once; try the one shown now, or a recovery code.",
};
