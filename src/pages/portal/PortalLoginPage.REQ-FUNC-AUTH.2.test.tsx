import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { clearPortalSession, setPortalSession } from "../../auth/portalSession";
import { server } from "../../mocks/server";
import { currentLocation, renderApp } from "../../test/renderApp";

const URL_PATH = "*/api/v1/auth/portal/login";
const PORTAL_401 = "Invalid mobile number or password";

async function signIn(mobile: string, password: string) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Mobile number"), mobile);
  await user.type(screen.getByLabelText("Password"), password);
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  return user;
}

function failWith(status: number, error = "server text") {
  server.use(
    http.post(URL_PATH, () =>
      HttpResponse.json({ success: false, data: null, error, meta: null }, { status }),
    ),
  );
}

describe("Farmer Portal login page (REQ-FUNC-AUTH.2)", () => {
  it("sends exactly { mobileNumber, password }, trimmed", async () => {
    let body: unknown;
    server.use(
      http.post(URL_PATH, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({
          success: true,
          data: { token: "t", tokenType: "Bearer", expiresAt: new Date(Date.now() + 60_000).toISOString(), role: "FARMER" },
          error: null,
          meta: null,
        });
      }),
    );
    renderApp("/portal/login");
    await signIn("  0771000001 ", "demo-password");
    await screen.findByRole("heading", { name: "Your dashboard" });
    expect(body).toEqual({ mobileNumber: "0771000001", password: "demo-password" });
  });

  it("successful login lands on /portal/dashboard inside the shell", async () => {
    renderApp("/portal/login");
    await signIn("0771000001", "demo-password");
    await screen.findByRole("heading", { name: "Your dashboard" });
    expect(currentLocation()).toBe("/portal/dashboard");
    expect(screen.getByRole("navigation", { name: "Main" })).toBeInTheDocument();
  });

  it("a 401 for a non-smartphone Farmer shows the combined message and nothing else", async () => {
    renderApp("/portal/login");
    await signIn("0771000003", "demo-password");
    const alert = await screen.findByText(/We could not sign you in/);
    expect(alert).toHaveTextContent("Collection Center");
    expect(alert).not.toHaveTextContent("401");
    expect(alert).not.toHaveTextContent(PORTAL_401);
  });

  it("a 401 for a wrong password renders the identical message", async () => {
    renderApp("/portal/login");
    await signIn("0771000003", "demo-password");
    const first = (await screen.findByText(/We could not sign you in/)).textContent;
    const user = userEvent.setup();
    await user.clear(screen.getByLabelText("Mobile number"));
    await user.type(screen.getByLabelText("Mobile number"), "0771000001");
    await user.clear(screen.getByLabelText("Password"));
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    const second = (await screen.findByText(/We could not sign you in/)).textContent;
    expect(second).toBe(first);
    expect(currentLocation()).toBe("/portal/login");
  });

  it("shows the 400, network and 500 messages without server text", async () => {
    failWith(400);
    renderApp("/portal/login");
    const user = await signIn("0771000001", "demo-password");
    expect(await screen.findByText("The sign-in request was not valid. Check your entries and try again.")).toBeInTheDocument();

    server.use(http.post(URL_PATH, () => HttpResponse.error()));
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Cannot reach the server. Check your connection and try again.")).toBeInTheDocument();

    failWith(500);
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Sign-in is unavailable right now. Please try again later.")).toBeInTheDocument();
    expect(screen.queryByText(/server text/)).not.toBeInTheDocument();
  });

  it("shows inline validation errors next to the fields (REQ-NF-USAB-4.2)", async () => {
    const user = userEvent.setup();
    renderApp("/portal/login");
    await user.click(await screen.findByRole("button", { name: "Sign in" }));
    expect(screen.getByText("Enter your mobile number.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();

    const mobile = screen.getByLabelText("Mobile number");
    await user.type(mobile, "077 100");
    await user.tab();
    expect(screen.getByText("Enter the number without spaces.")).toBeInTheDocument();
    expect(mobile).toHaveAttribute("aria-invalid", "true");

    await user.clear(mobile);
    await user.type(mobile, "1".repeat(21));
    await user.tab();
    expect(screen.getByText(/Mobile number is too long/)).toBeInTheDocument();
  });

  it("does not enforce a Sri Lankan number format (TBD-27)", async () => {
    const user = userEvent.setup();
    renderApp("/portal/login");
    await user.type(await screen.findByLabelText("Mobile number"), "+94771234567");
    await user.tab();
    expect(screen.queryByText(/Mobile number is too long|without spaces|Enter your mobile/)).not.toBeInTheDocument();
  });

  it("always shows the smartphone note and the Staff link", async () => {
    renderApp("/portal/login");
    expect(await screen.findByText("Only available if you have registered a smartphone with your Collection Center.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Staff or Admin? Sign in here" })).toHaveAttribute("href", "/login");
  });

  it("shows the expired notice after a session ended", async () => {
    setPortalSession({ token: "t", expiresAt: new Date(Date.now() + 60_000).toISOString() });
    clearPortalSession(true);
    renderApp("/portal/login");
    expect(await screen.findByText("Your session has ended. Please sign in again.")).toHaveAttribute("role", "status");
  });

  it("never puts the mobile number in the URL", async () => {
    renderApp("/portal/login");
    await signIn("0771000003", "demo-password");
    await screen.findByText(/We could not sign you in/);
    expect(currentLocation()).not.toContain("0771000003");
    expect(window.location.href).not.toContain("0771000003");
  });
});
