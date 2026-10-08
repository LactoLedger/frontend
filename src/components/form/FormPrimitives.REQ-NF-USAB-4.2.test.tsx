import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import FormMessage from "./FormMessage";
import OfflineNotice from "./OfflineNotice";
import RadioGroupField from "./RadioGroupField";
import SelectField from "./SelectField";
import StatusChip from "./StatusChip";
import TextAreaField from "./TextAreaField";
import TextField from "./TextField";

describe("form primitives (REQ-NF-USAB-4.2)", () => {
  it("TextField wires label, hint and the error directly under the field", () => {
    render(<TextField label="Mobile number" hint="Digits only" error="Enter a number." value="" onChange={() => undefined} />);
    const input = screen.getByLabelText("Mobile number");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Digits only Enter a number.");
  });

  it("TextField has no aria-invalid and no description without an error or hint", () => {
    render(<TextField label="Name" value="" onChange={() => undefined} />);
    const input = screen.getByLabelText("Name");
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(input).not.toHaveAttribute("aria-describedby");
  });

  it("TextField reports typed text", async () => {
    const onChange = vi.fn();
    render(<TextField label="Name" value="" onChange={onChange} />);
    await userEvent.setup().type(screen.getByLabelText("Name"), "a");
    expect(onChange).toHaveBeenCalledWith("a");
  });

  it("TextAreaField shows the characters left and wires its error", () => {
    render(<TextAreaField label="Notes" value="abc" maxCharacters={10} error="Too long." onChange={() => undefined} />);
    expect(screen.getByText("7 characters left")).toBeInTheDocument();
    expect(screen.getByLabelText("Notes")).toHaveAccessibleDescription("Too long.");
  });

  it("SelectField wires its error and offers a placeholder option", () => {
    render(
      <SelectField
        label="Role"
        value=""
        placeholder="Choose a role"
        options={[{ value: "STAFF", label: "Staff" }]}
        error="Choose a role."
        onChange={() => undefined}
      />,
    );
    const select = screen.getByLabelText("Role");
    expect(select).toHaveAccessibleDescription("Choose a role.");
    expect(screen.getByRole("option", { name: "Choose a role" })).toBeInTheDocument();
  });

  it("RadioGroupField is a fieldset with a legend, nothing preselected, and an error", async () => {
    const onChange = vi.fn();
    render(
      <RadioGroupField
        legend="Phone type"
        value={null}
        options={[
          { value: "FEATURE_PHONE", label: "Basic phone" },
          { value: "SMARTPHONE", label: "Smartphone" },
        ]}
        error="Choose the phone type."
        onChange={onChange}
      />,
    );
    const group = screen.getByRole("group", { name: "Phone type" });
    expect(group).toHaveAccessibleDescription("Choose the phone type.");
    for (const radio of screen.getAllByRole("radio")) expect(radio).not.toBeChecked();
    await userEvent.setup().click(screen.getByRole("radio", { name: "Smartphone" }));
    expect(onChange).toHaveBeenCalledWith("SMARTPHONE");
  });

  it("FormMessage uses role alert for errors, status otherwise, and renders nothing when empty", () => {
    const { rerender } = render(<FormMessage>Not saved.</FormMessage>);
    expect(screen.getByRole("alert")).toHaveTextContent("Not saved.");
    rerender(<FormMessage tone="success">Saved.</FormMessage>);
    expect(screen.getByRole("status")).toHaveTextContent("Saved.");
    rerender(<FormMessage>{null}</FormMessage>);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("StatusChip shows a symbol AND words (never colour alone)", () => {
    const { container } = render(<StatusChip tone="warning">Open</StatusChip>);
    expect(container).toHaveTextContent("! Open");
    expect(container.querySelector("[aria-hidden='true']")).not.toBeNull();
  });

  it("OfflineNotice shows only while offline", () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    const { unmount } = render(<OfflineNotice />);
    expect(screen.getByRole("status")).toHaveTextContent(/You are offline/);
    unmount();
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    render(<OfflineNotice />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
