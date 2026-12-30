import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { deleteApplication, setArchived } from "@/lib/application-actions";

import { saveJobDetails } from "./actions";
import { ApplicationMenu } from "./application-menu";

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => null }));
vi.mock("@/lib/application-actions", () => ({
  setArchived: vi.fn(async () => ({ ok: true, data: null })),
  deleteApplication: vi.fn(async () => ({ ok: true, data: null })),
}));
vi.mock("./actions", () => ({ saveJobDetails: vi.fn(async () => ({ ok: true, data: null })) }));
vi.mock("@/components/toast", () => ({ toast: vi.fn(), toastResult: (result: unknown) => result }));

const details = { company: "Ledgerly", role: "Teller", location: "" };

describe("the application's menu (E9-5)", () => {
  it("archives or unarchives", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ApplicationMenu id="app-1" archived={false} details={details} />);
    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Archive" }));
    expect(setArchived).toHaveBeenLastCalledWith({ id: "app-1", archived: true });

    rerender(<ApplicationMenu id="app-1" archived details={details} />);
    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Unarchive" }));
    expect(setArchived).toHaveBeenLastCalledWith({ id: "app-1", archived: false });
  });

  it("deletes after asking, then goes back to the list", async () => {
    const user = userEvent.setup();
    render(<ApplicationMenu id="app-1" archived={false} details={details} />);
    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete…" }));
    await user.click(screen.getByRole("button", { name: "Delete application" }));
    expect(deleteApplication).toHaveBeenCalledWith({ id: "app-1" });
    expect(router.push).toHaveBeenCalledWith("/applications");
  });

  it("corrects the company, role and location (hunt)", async () => {
    const user = userEvent.setup();
    render(<ApplicationMenu id="app-1" archived={false} details={details} />);
    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Edit job details…" }));
    await user.clear(screen.getByLabelText("Company"));
    await user.type(screen.getByLabelText("Company"), "Ledgerly Bank");
    await user.type(screen.getByLabelText("Location"), "Kigali");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(saveJobDetails).toHaveBeenCalledWith({ id: "app-1", company: "Ledgerly Bank", role: "Teller", location: "Kigali" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
