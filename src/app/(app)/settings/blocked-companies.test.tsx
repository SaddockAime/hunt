import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { neverShowCompany, showCompanyAgain } from "@/lib/safety/actions";

import { BlockedCompanies } from "./blocked-companies";

vi.mock("@/lib/safety/actions", () => ({ neverShowCompany: vi.fn(), showCompanyAgain: vi.fn() }));
vi.mock("@/components/toast", () => ({ toast: vi.fn(), toastResult: (result: unknown) => result }));

beforeEach(() => {
  vi.mocked(neverShowCompany).mockReset().mockResolvedValue({ ok: true, data: { dismissed: 0 } });
  vi.mocked(showCompanyAgain).mockReset().mockResolvedValue({ ok: true, data: undefined });
});

describe("Settings → Job search → blocked companies (hunt)", () => {
  it("lists them, each with Unblock", async () => {
    render(<BlockedCompanies initial={[{ id: "b1", name: "Shady Deals Ltd" }, { id: "b2", name: "Quick Cash" }]} />);
    const list = screen.getByRole("list", { name: "Blocked companies" });
    expect(within(list).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["Shady Deals LtdUnblock", "Quick CashUnblock"]);
    await userEvent.click(screen.getByRole("button", { name: "Unblock Quick Cash" }));
    expect(showCompanyAgain).toHaveBeenCalledWith({ id: "b2" });
  });

  it("blocks one by name, and not an empty name", async () => {
    render(<BlockedCompanies initial={[]} />);
    expect(screen.getByText("None yet.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Block" }));
    expect(neverShowCompany).not.toHaveBeenCalled();

    const field = screen.getByLabelText("Block a company by name");
    await userEvent.type(field, "Shady Deals{Enter}");
    expect(neverShowCompany).toHaveBeenCalledWith({ name: "Shady Deals" });
    expect(field).toHaveValue("");
  });
});
