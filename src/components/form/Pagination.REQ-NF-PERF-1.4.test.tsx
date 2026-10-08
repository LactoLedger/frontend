import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Pagination from "./Pagination";

const meta = (page: number, totalPages: number, total = 45) => ({ total, page, limit: 20, totalPages });

function setup(m: ReturnType<typeof meta> | null) {
  const onPageChange = vi.fn();
  const onLimitChange = vi.fn();
  render(<Pagination meta={m} limit={20} onPageChange={onPageChange} onLimitChange={onLimitChange} />);
  return { onPageChange, onLimitChange, user: userEvent.setup() };
}

describe("Pagination (REQ-NF-PERF-1.4)", () => {
  it("reads the envelope meta: page, total pages and total", () => {
    setup(meta(2, 3));
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    expect(screen.getByText("45 in total")).toBeInTheDocument();
  });

  it("disables Previous on the first page and moves forward", async () => {
    const { onPageChange, user } = setup(meta(1, 3));
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it("disables Next on the last page and moves back", async () => {
    const { onPageChange, user } = setup(meta(3, 3));
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it("handles totalPages 0 (empty result): page 1 of 1, both buttons disabled", () => {
    setup(meta(1, 0, 0));
    expect(screen.getByText("Page 1 of 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("is disabled while there is no meta yet", () => {
    setup(null);
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    expect(screen.getByText("0 in total")).toBeInTheDocument();
  });

  it("offers page sizes 20, 50 and 100", async () => {
    const { onLimitChange, user } = setup(meta(1, 1));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["20", "50", "100"]);
    await user.selectOptions(screen.getByLabelText("Per page"), "50");
    expect(onLimitChange).toHaveBeenCalledWith(50);
  });
});
