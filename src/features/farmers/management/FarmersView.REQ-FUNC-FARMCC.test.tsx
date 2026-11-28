import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { MOCK_FARMERS } from "../../../mocks/handlers";
import { server } from "../../../mocks/server";
import { currentLocation, renderApp, seedSession } from "../../../test/renderApp";
import { farmerCache } from "../farmerCache";

const COMPLETE = MOCK_FARMERS[1]; // consent recorded, smartphone
const FEATURE = MOCK_FARMERS[0]; // consent recorded, basic phone
const INCOMPLETE = MOCK_FARMERS[3]; // no consent recorded
const MOBILE_BUTTON = /^0\d{9}$/;

interface Seen {
  url: string;
  method: string;
  body: Promise<string>;
}
const seen: Seen[] = [];
server.events.on("request:start", ({ request }) => {
  seen.push({ url: request.url, method: request.method, body: request.clone().text() });
});

function setOnline(value: boolean) {
  Object.defineProperty(navigator, "onLine", { configurable: true, value });
  act(() => {
    window.dispatchEvent(new Event(value ? "online" : "offline"));
  });
}

afterEach(() => {
  seen.length = 0;
  setOnline(true);
});

async function open(path = "/farmers", role = "COLLECTION_CENTER_ADMIN") {
  await seedSession(role);
  renderApp(path);
  return userEvent.setup();
}

const farmerListRequests = () => seen.filter((r) => /\/api\/v1\/farmers\?/.test(r.url));
const field = (label: string) => screen.getByLabelText(label);

describe("Farmer list (REQ-FUNC-FARMCC.5, REQ-NF-PERF-1.4)", () => {
  it("shows exactly the server meta and paginates through the URL", async () => {
    const user = await open();
    expect(await screen.findByText("Page 1 of 2")).toBeInTheDocument();
    expect(screen.getByText("25 in total")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: MOBILE_BUTTON })).toHaveLength(20);

    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Page 2 of 2")).toBeInTheDocument();
    expect(currentLocation()).toContain("page=2");
    await waitFor(() => expect(screen.getAllByRole("button", { name: MOBILE_BUTTON })).toHaveLength(5));
  });

  it("searches by the full mobile number, debounced into one request, and resets to page 1", async () => {
    const user = await open("/farmers?page=2");
    await screen.findByText("Page 2 of 2");
    seen.length = 0;
    const number = MOCK_FARMERS[4].mobileNumber;
    await user.type(field("Search by mobile number"), number);
    await waitFor(() => expect(currentLocation()).toContain(`search=${number}`));
    await waitFor(() => expect(screen.getAllByRole("button", { name: MOBILE_BUTTON })).toHaveLength(1));
    expect(currentLocation()).toContain("page=1");
    const searched = farmerListRequests().filter((r) => r.url.includes("search="));
    expect(searched).toHaveLength(1); // typed 10 characters, one request after the pause
    expect(searched[0].url).toContain(`search=${number}`);
  });

  it("shows how to search, and has no Sort by control", async () => {
    await open();
    await screen.findByText("Page 1 of 2");
    expect(screen.getByText("Type the full mobile number.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Sort by")).not.toBeInTheDocument();
  });

  it("orders by registration date: Oldest first and Newest first, on the server", async () => {
    const user = await open();
    await screen.findByText("Page 1 of 2");
    expect(field("Order")).toHaveValue("desc");
    expect(within(field("Order")).getByRole("option", { name: "Oldest first" })).toHaveValue("asc");
    expect(within(field("Order")).getByRole("option", { name: "Newest first" })).toHaveValue("desc");
    seen.length = 0;
    await user.selectOptions(field("Order"), "asc");
    await waitFor(() => expect(currentLocation()).toMatch(/order=asc/));
    await waitFor(() => expect(farmerListRequests().at(-1)?.url).toMatch(/sort=createdAt.*order=asc|order=asc.*sort=createdAt/));
    expect(farmerListRequests().every((r) => !r.url.includes("mobileNumber"))).toBe(true);
  });

  it("restores the place from the URL (refresh and Back keep the place)", async () => {
    await open("/farmers?page=2&limit=20&order=asc");
    expect(await screen.findByText("Page 2 of 2")).toBeInTheDocument();
    expect(field("Order")).toHaveValue("asc");
  });

  it("an old bookmarked ?sort=mobileNumber falls back to createdAt and never reaches the server", async () => {
    await open("/farmers?page=2&limit=20&sort=mobileNumber&order=asc");
    expect(await screen.findByText("Page 2 of 2")).toBeInTheDocument(); // would be an error if the server got sort=mobileNumber
    expect(field("Order")).toHaveValue("asc");
    expect(farmerListRequests().length).toBeGreaterThan(0);
    expect(farmerListRequests().every((r) => r.url.includes("sort=createdAt") || !r.url.includes("sort="))).toBe(true);
    expect(farmerListRequests().some((r) => r.url.includes("mobileNumber"))).toBe(false);
  });

  it("falls back to defaults for junk URL params", async () => {
    await open("/farmers?page=-4&limit=7&sort=evil&order=sideways");
    expect(await screen.findByText("Page 1 of 2")).toBeInTheDocument();
    expect(field("Order")).toHaveValue("desc");
  });

  it("shows plain-language status for each Farmer", async () => {
    await open(`/farmers?search=${INCOMPLETE.mobileNumber}`);
    const row = (await screen.findByRole("button", { name: INCOMPLETE.mobileNumber })).closest("tr") as HTMLElement;
    expect(within(row).getByText("Consent not recorded")).toBeInTheDocument();
    expect(within(row).getByText("Smartphone")).toBeInTheDocument(); // index 3 is odd: smartphone
  });

  it("shows an empty state for a search with no match", async () => {
    await open("/farmers?search=0999");
    expect(
      await screen.findByText("No Farmer has this mobile number. Check that you typed the full number."),
    ).toBeInTheDocument();
  });

  it("shows an inline error with Try again", async () => {
    server.use(http.get("*/api/v1/farmers", () => HttpResponse.error()));
    await open();
    expect(await screen.findByText(/Could not load the Farmers/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("an initial-load 403 goes to /403 and never shows backend text", async () => {
    server.use(
      http.get("*/api/v1/farmers", () =>
        HttpResponse.json({ success: false, error: "SECRET BACKEND TEXT" }, { status: 403 }),
      ),
    );
    await open();
    expect(await screen.findByRole("heading", { name: "Access denied" })).toBeInTheDocument();
    expect(screen.queryByText(/SECRET BACKEND TEXT/)).not.toBeInTheDocument();
  });

  it("keeps the loaded list visible when offline and disables writes", async () => {
    await open();
    await screen.findByText("Page 1 of 2");
    setOnline(false);
    expect(screen.getByText(/You are offline/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: MOBILE_BUTTON })).toHaveLength(20);
    expect(screen.getByRole("button", { name: "Register Farmer" })).toBeDisabled();
  });
});

describe("Register New Farmer (REQ-FUNC-FARMCC.1, FARMCC.2, FARMCC.7, REQ-NF-USAB-4.2)", () => {
  it("registers, then requires the signed-consent step and shows the SERVER time", async () => {
    await seedSession();
    await farmerCache.replaceAll("mock-center-1", MOCK_FARMERS);
    renderApp("/farmers");
    const user = userEvent.setup();
    await screen.findByText("Page 1 of 2");

    await user.type(field("Mobile number"), "0770000001");
    await user.click(screen.getByRole("radio", { name: "Basic phone" }));
    await user.click(screen.getByRole("button", { name: "Register Farmer" }));
    expect(await screen.findByText("Farmer 0770000001 was registered.")).toBeInTheDocument();

    const registration = seen.find((r) => r.method === "POST" && r.url.endsWith("/api/v1/farmers"));
    expect(JSON.parse(await (registration as Seen).body)).toEqual({
      mobileNumber: "0770000001",
      phoneType: "FEATURE_PHONE",
    });
    // The Intake form can already find the new Farmer, still without consent.
    expect((await farmerCache.getAll()).find((f) => f.mobileNumber === "0770000001")).toMatchObject({
      registrationComplete: false,
    });

    expect(screen.getByText(/Registration is not complete: record the signed paper consent/)).toBeInTheDocument();
    const record = screen.getByRole("button", { name: "Record consent" });
    expect(record).toBeDisabled();
    await user.click(
      screen.getByLabelText("The Farmer has signed the paper consent form at this Collection Center"),
    );
    expect(record).toBeEnabled();
    await user.click(record);

    expect(await screen.findByText(/Recorded by the system at/)).toBeInTheDocument();
    const consent = seen.find((r) => r.url.endsWith("/consent"));
    expect(await (consent as Seen).body).toBe(""); // no body, no timestamp: the server logs it
    expect((await farmerCache.getAll()).find((f) => f.mobileNumber === "0770000001")).toMatchObject({
      registrationComplete: true,
    });
  });

  it("starts with no phone type chosen and shows inline errors, focusing the first invalid field", async () => {
    const user = await open();
    await screen.findByText("Page 1 of 2");
    for (const radio of screen.getAllByRole("radio")) expect(radio).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: "Register Farmer" }));
    expect(field("Mobile number")).toHaveFocus();
    expect(field("Mobile number")).toHaveAccessibleDescription("Enter the Farmer's mobile number.");
    expect(screen.getByRole("group", { name: "Phone type" })).toHaveAccessibleDescription("Choose the phone type.");
    expect(seen.some((r) => r.method === "POST")).toBe(false);
  });

  it("rejects 21 characters inline and clears the error as soon as it is fixed", async () => {
    const user = await open();
    await screen.findByText("Page 1 of 2");
    await user.type(field("Mobile number"), "1".repeat(21));
    await user.tab();
    expect(field("Mobile number")).toHaveAccessibleDescription(/at most 20/);
    await user.clear(field("Mobile number"));
    await user.type(field("Mobile number"), "1".repeat(20));
    expect(field("Mobile number")).not.toHaveAttribute("aria-invalid");
  });

  it("maps 409 to the mobile field without saying where it is registered", async () => {
    const user = await open();
    await screen.findByText("Page 1 of 2");
    await user.type(field("Mobile number"), FEATURE.mobileNumber);
    await user.click(screen.getByRole("radio", { name: "Smartphone" }));
    await user.click(screen.getByRole("button", { name: "Register Farmer" }));
    await waitFor(() =>
      expect(field("Mobile number")).toHaveAccessibleDescription("This mobile number is already registered."),
    );
    expect(screen.queryByText(/another Collection Center/)).not.toBeInTheDocument();
  });

  it("maps a 400 to a form-level message", async () => {
    server.use(
      http.post("*/api/v1/farmers", () => HttpResponse.json({ success: false, error: "Invalid request" }, { status: 400 })),
    );
    const user = await open();
    await screen.findByText("Page 1 of 2");
    await user.type(field("Mobile number"), "0770000002");
    await user.click(screen.getByRole("radio", { name: "Smartphone" }));
    await user.click(screen.getByRole("button", { name: "Register Farmer" }));
    expect(await screen.findByText(/The registration was not accepted/)).toBeInTheDocument();
  });

  it("sends exactly one request for a double tap", async () => {
    let calls = 0;
    server.use(
      http.post("*/api/v1/farmers", async () => {
        calls += 1;
        await new Promise((resolve) => setTimeout(resolve, 80));
        return HttpResponse.json(
          { success: true, data: { farmerId: "new-1", mobileNumber: "0770000003", registrationComplete: false }, error: null, meta: null },
          { status: 201 },
        );
      }),
    );
    const user = await open();
    await screen.findByText("Page 1 of 2");
    await user.type(field("Mobile number"), "0770000003");
    await user.click(screen.getByRole("radio", { name: "Smartphone" }));
    await user.dblClick(screen.getByRole("button", { name: "Register Farmer" }));
    await screen.findByText("Farmer 0770000003 was registered.");
    expect(calls).toBe(1);
  });

  it("has no bank fields in the registration form", async () => {
    await open();
    await screen.findByText("Page 1 of 2");
    const region = screen.getByRole("region", { name: "Register New Farmer" });
    expect(within(region).queryByText(/bank/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /bank details/i })).not.toBeInTheDocument();
  });
});

describe("Farmer detail (REQ-FUNC-FARMCC.2 to .4, .8)", () => {
  it("offers bank details only for an existing Farmer, and shows only the masked number", async () => {
    const user = await open(`/farmers?farmer=${COMPLETE.farmerId}`);
    expect(await screen.findByRole("heading", { name: `Farmer ${COMPLETE.mobileNumber}` })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Add bank details" })).toBeInTheDocument();
    expect(screen.getByText(/the saved account number is never shown/)).toBeInTheDocument();

    await user.type(field("Bank name"), "Test Bank");
    await user.type(field("Account number"), "1234567890");
    await user.type(field("Account holder's name"), "A. Farmer");
    expect(field("Account number")).toHaveAttribute("autocomplete", "off");
    await user.click(screen.getByRole("button", { name: "Add bank details" }));

    expect(await screen.findByText(/Account number: \*{6}7890/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("1234567890");
    expect(field("Account number")).toHaveValue("");
    expect(field("Bank name")).toHaveValue("");
    expect(field("Account holder's name")).toHaveValue("");
    expect(screen.getByRole("heading", { name: "Replace bank details" })).toBeInTheDocument();
    expect(currentLocation()).not.toContain("1234567890");
  });

  it("fully masks a short account number", async () => {
    const user = await open(`/farmers?farmer=${COMPLETE.farmerId}`);
    await screen.findByRole("heading", { name: "Add bank details" });
    await user.type(field("Bank name"), "B");
    await user.type(field("Account number"), "1234567");
    await user.type(field("Account holder's name"), "H");
    await user.click(screen.getByRole("button", { name: "Add bank details" }));
    expect(await screen.findByText(/Account number: \*{7}\./)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/1234567/);
  });

  it("clears the account number even when saving fails, and keeps the other fields", async () => {
    server.use(http.put("*/api/v1/farmers/:id/bank-details", () => HttpResponse.error()));
    const user = await open(`/farmers?farmer=${COMPLETE.farmerId}`);
    await screen.findByRole("heading", { name: "Add bank details" });
    await user.type(field("Bank name"), "Test Bank");
    await user.type(field("Account number"), "1234567890");
    await user.type(field("Account holder's name"), "A. Farmer");
    await user.click(screen.getByRole("button", { name: "Add bank details" }));
    expect(await screen.findByText(/Cannot reach the server/)).toBeInTheDocument();
    expect(field("Account number")).toHaveValue("");
    expect(field("Bank name")).toHaveValue("Test Bank");
  });

  it("validates the bank limits inline", async () => {
    const user = await open(`/farmers?farmer=${COMPLETE.farmerId}`);
    await screen.findByRole("heading", { name: "Add bank details" });
    await user.click(screen.getByRole("button", { name: "Add bank details" }));
    expect(field("Bank name")).toHaveFocus();
    expect(field("Account number")).toHaveAccessibleDescription("Enter the account number.");
    await user.type(field("Account number"), "9".repeat(51));
    expect(field("Account number")).toHaveAccessibleDescription(/at most 50/);
  });

  it("changes the phone type and shows Farmer Portal eligibility", async () => {
    const user = await open(`/farmers?farmer=${FEATURE.farmerId}`);
    expect(await screen.findByText("Cannot use the Farmer Portal yet")).toBeInTheDocument();
    expect(screen.getByText(/SMS Receipts are sent to every Farmer either way/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Phone type"), "SMARTPHONE");
    await user.click(screen.getByRole("button", { name: "Save phone type" }));
    expect(await screen.findByText("Phone type saved.")).toBeInTheDocument();
    expect(screen.getByText("Can use the Farmer Portal")).toBeInTheDocument();
  });

  it("saves and clears contact details", async () => {
    const user = await open(`/farmers?farmer=${FEATURE.farmerId}`);
    await screen.findByRole("heading", { name: "Contact details" });
    await user.type(screen.getByRole("textbox", { name: "Contact details" }), "Call after 5pm");
    await user.click(screen.getByRole("button", { name: "Save contact details" }));
    expect(await screen.findByText("Contact details saved.")).toBeInTheDocument();
    expect(screen.getByText("Call after 5pm", { selector: "dd" })).toBeInTheDocument();

    await user.clear(screen.getByRole("textbox", { name: "Contact details" }));
    await user.click(screen.getByRole("button", { name: "Save contact details" }));
    expect(await screen.findByText("Contact details removed.")).toBeInTheDocument();
    expect(screen.getByText("None saved")).toBeInTheDocument();
  });

  it("records consent from the detail of a Farmer without consent", async () => {
    const user = await open(`/farmers?farmer=${INCOMPLETE.farmerId}`);
    expect(await screen.findByText(/Registration is not complete/)).toBeInTheDocument();
    await user.click(
      screen.getByLabelText("The Farmer has signed the paper consent form at this Collection Center"),
    );
    await user.click(screen.getByRole("button", { name: "Record consent" }));
    expect(await screen.findByText(/Consent\s*Recorded by the system at|Recorded by the system at/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/Registration is not complete/)).not.toBeInTheDocument());
  });

  it("treats a repeat consent call as success", async () => {
    const user = await open(`/farmers?farmer=${INCOMPLETE.farmerId}`);
    await screen.findByText(/Registration is not complete/);
    // Someone else records the consent first: the original record is returned again.
    await fetch("http://api.test/api/v1/farmers/" + INCOMPLETE.farmerId + "/consent", {
      method: "POST",
      headers: { Authorization: "Bearer mock-token" },
    });
    await user.click(
      screen.getByLabelText("The Farmer has signed the paper consent form at this Collection Center"),
    );
    await user.click(screen.getByRole("button", { name: "Record consent" }));
    await waitFor(() => expect(screen.queryByText(/Registration is not complete/)).not.toBeInTheDocument());
    expect(screen.queryByText(/not allowed|Something went wrong|Cannot reach/)).not.toBeInTheDocument();
  });

  it("shows an inline not-found (not /404) for an unknown Farmer and returns to the list", async () => {
    const user = await open("/farmers?farmer=does-not-exist");
    expect(await screen.findByText("This Farmer was not found.")).toBeInTheDocument();
    expect(currentLocation()).toContain("/farmers");
    await user.click(screen.getByRole("button", { name: "Back to the list" }));
    expect(currentLocation()).not.toContain("farmer=");
    expect(screen.getByRole("heading", { name: "Farmers" })).toBeInTheDocument();
  });

  it("disables every write while offline", async () => {
    await open(`/farmers?farmer=${COMPLETE.farmerId}`);
    await screen.findByRole("heading", { name: "Add bank details" });
    setOnline(false);
    expect(screen.getByRole("button", { name: "Save phone type" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save contact details" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add bank details" })).toBeDisabled();
    expect(screen.getByText(/You are offline/)).toBeInTheDocument();
  });

  it("lets Collection Center Staff do the Farmer actions too (TBD-07)", async () => {
    const user = await open(`/farmers?farmer=${FEATURE.farmerId}`, "COLLECTION_CENTER_STAFF");
    await screen.findByRole("heading", { name: "Contact details" });
    await user.selectOptions(screen.getByLabelText("Phone type"), "SMARTPHONE");
    await user.click(screen.getByRole("button", { name: "Save phone type" }));
    expect(await screen.findByText("Phone type saved.")).toBeInTheDocument();
  });

  it("shows a 403 on an action inline", async () => {
    server.use(
      http.patch("*/api/v1/farmers/:id/phone-type", () => HttpResponse.json({ success: false, error: "x" }, { status: 403 })),
    );
    const user = await open(`/farmers?farmer=${FEATURE.farmerId}`);
    await screen.findByRole("heading", { name: "Contact details" });
    await user.selectOptions(screen.getByLabelText("Phone type"), "SMARTPHONE");
    await user.click(screen.getByRole("button", { name: "Save phone type" }));
    expect(await screen.findByText("You are not allowed to do this.")).toBeInTheDocument();
  });
});
