import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toastCallFailure, toastResult } from "@/components/toast";

import { signIn } from "./actions";
import { LoginForm } from "./login-form";
import { loginMessages } from "./messages";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("./actions", () => ({ signIn: vi.fn(), signInWithForm: vi.fn() }));
vi.mock("@/components/toast", () => ({ toastResult: vi.fn(), toastCallFailure: vi.fn() }));

const email = () => screen.getByLabelText("Email");

/** Fills in the account's email and the password; `{Enter}` in the password submits. */
async function fill(password: string) {
  await userEvent.type(email(), "jane@example.org");
  await userEvent.type(screen.getByLabelText("Password"), password);
}

describe("LoginForm", () => {
  beforeEach(() => {
    vi.mocked(signIn).mockReset();
    replace.mockReset();
  });

  it("asks for the email, focused, and the password, with the browser's autofill", () => {
    render(<LoginForm />);
    expect(email()).toHaveFocus();
    expect(email()).toHaveAttribute("type", "email");
    expect(email()).toHaveAttribute("autocomplete", "username");
    const password = screen.getByLabelText("Password");
    expect(password).toHaveAttribute("type", "password");
    expect(password).toHaveAttribute("autocomplete", "current-password");
    expect(screen.getByRole("checkbox", { name: "Keep me signed in for 30 days" })).not.toBeChecked();
  });

  it("names its fields, so the browser can post them before scripts run", () => {
    const { container } = render(<LoginForm next="/profile" />);
    expect(email()).toHaveAttribute("name", "email");
    expect(screen.getByLabelText("Password")).toHaveAttribute("name", "password");
    expect(screen.getByRole("checkbox", { name: "Keep me signed in for 30 days" })).toHaveAttribute("name", "remember");
    expect(container.querySelector('input[type="hidden"][name="next"]')).toHaveValue("/profile");
  });

  it("shows and hides the password", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "text");
    await user.click(screen.getByRole("button", { name: "Hide password" }));
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
  });

  it("asks for both on a submit with either missing, without calling the server", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByRole("alert")).toHaveTextContent(loginMessages.empty);
    expect(screen.getByLabelText("Password")).toBeInvalid();
    expect(screen.getByLabelText("Password")).toHaveFocus();
    await user.type(screen.getByLabelText("Password"), "correct horse{Enter}");
    expect(screen.getByRole("alert")).toHaveTextContent(loginMessages.empty);
    expect(signIn).not.toHaveBeenCalled();
  });

  it("shows the server's error, and clears it when typing again", async () => {
    vi.mocked(signIn).mockResolvedValue({ ok: false, error: loginMessages.wrong });
    render(<LoginForm />);
    await fill("hunter2{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent(loginMessages.wrong);
    expect(screen.getByLabelText("Password")).toHaveAccessibleDescription(loginMessages.wrong);

    await userEvent.type(screen.getByLabelText("Password"), "x");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows 'Signing in…' while waiting, then welcomes the user and goes to the next page", async () => {
    let finish!: (value: Awaited<ReturnType<typeof signIn>>) => void;
    vi.mocked(signIn).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<LoginForm next="/profile" />);

    await userEvent.click(screen.getByRole("checkbox", { name: "Keep me signed in for 30 days" }));
    await fill("correct horse{Enter}");
    expect(screen.getByRole("button", { name: "Signing in…" })).toBeDisabled();
    expect(signIn).toHaveBeenCalledWith({ email: "jane@example.org", password: "correct horse", remember: true, next: "/profile" });

    const result = { ok: true as const, data: { redirectTo: "/profile" }, toast: "Welcome back, Jane." };
    finish(result);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/profile"));
    expect(toastResult).toHaveBeenCalledWith(result);
  });

  it("stays on the form, with the button working again, when the connection drops mid sign-in", async () => {
    vi.mocked(signIn).mockRejectedValue(new TypeError("Failed to fetch"));
    render(<LoginForm />);
    await fill("correct horse{Enter}");
    await waitFor(() => expect(toastCallFailure).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
  });

  it("asks for the authenticator's code once the account turns out to need it, and goes back to it when it's wrong (hunt)", async () => {
    vi.mocked(signIn).mockResolvedValueOnce({ ok: false, error: loginMessages.needCode });
    render(<LoginForm />);
    expect(screen.queryByLabelText("Code from your authenticator app")).not.toBeInTheDocument();
    await fill("correct horse{Enter}");

    const code = await screen.findByLabelText("Code from your authenticator app");
    expect(code).toHaveAttribute("name", "code");
    expect(code).toHaveAttribute("autocomplete", "one-time-code");
    expect(code).toHaveAttribute("inputmode", "numeric");
    await waitFor(() => expect(code).toHaveFocus());

    vi.mocked(signIn).mockResolvedValueOnce({ ok: false, error: loginMessages.wrongCode });
    await userEvent.type(code, "123456{Enter}");
    expect(signIn).toHaveBeenLastCalledWith({ email: "jane@example.org", password: "correct horse", code: "123456", remember: false, next: undefined });
    expect(await screen.findByRole("alert")).toHaveTextContent(loginMessages.wrongCode);
    await waitFor(() => expect(code).toHaveFocus());
  });
});
