import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { clearAggregatorSession, getAggregatorToken, setAggregatorSession } from "../../auth/aggregatorSession";
import { server } from "../../mocks/server";
import { currentLocation, renderApp, seedAggregatorSession } from "../../test/renderApp";

const URL_PATH = "*/api/v1/auth/aggregator/login";

async function signIn(username: string, password: string) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Username"), username);
  await user.type(screen.getByLabelText("Password"), password);
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  return user;
}

function failWith(status: number, error = "server text") {
  server.use(http.post(URL_PATH, () => HttpResponse.json({ success: false, data: null, error, meta: null }, { status })));
}

function loginAs(role: string) {
  server.use(
    http.post(URL_PATH, () =>
      HttpResponse.json({
        success: true,
        data: { token: "t", tokenType: "Bearer", expiresAt: new Date(Date.now() + 60_000).toISOString(), role },
        error: null,
        meta: null,
      }),
    ),
  );
}

describe("Aggregator login page (REQ-FUNC-AUTH.4)", () => {
  it("shows the wording and no account-creation, reset or cross-surface links", async () => {
    renderApp("/aggregator/login");
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Aggregator Management: network overview");
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryByText(/forgot|reset|create account|register/i)).not.toBeInTheDocument();
  });

  it("sends exactly { username, password } and lands on the dashboard inside the shell", async () => {
    let body: unknown;
    server.use(
      http.post(URL_PATH, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({
          success: true,
          data: { token: "mock-aggregator-token", tokenType: "Bearer", expiresAt: new Date(Date.now() + 60_000).toISOString(), role: "AGGREGATOR_MANAGEMENT" },
          error: null,
          meta: null,
        });
      }),
    );
    renderApp("/aggregator/login");
    await signIn("demo-aggregator", "demo-password");
    await screen.findByRole("heading", { name: "Network overview" });
    expect(body).toEqual({ username: "demo-aggregator", password: "demo-password" });
    await waitFor(() => expect(currentLocation()).toBe("/aggregator/dashboard"));
    expect(getAggregatorToken()).toBe("mock-aggregator-token");
  });

  it("every 401 shows the same generic text and never the server text or the credentials", async () => {
    renderApp("/aggregator/login");
    const user = await signIn("demo-aggregator", "wrong-password");
    const first = (await screen.findByText(/We could not sign you in/)).textContent;
    expect(first).not.toMatch(/401|Invalid credentials|wrong-password/);
    await user.clear(screen.getByLabelText("Username"));
    await user.type(screen.getByLabelText("Username"), "someone-else");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect((await screen.findByText(/We could not sign you in/)).textContent).toBe(first);
    await waitFor(() => expect(currentLocation()).toBe("/aggregator/login"));
    expect(getAggregatorToken()).toBeNull();
  });

  it("a response with the wrong role shows the same generic text and keeps nothing", async () => {
    loginAs("COLLECTION_CENTER_ADMIN");
    renderApp("/aggregator/login");
    await signIn("demo-aggregator", "demo-password");
    expect(await screen.findByText(/We could not sign you in/)).toBeInTheDocument();
    expect(screen.queryByText(/COLLECTION_CENTER_ADMIN/)).not.toBeInTheDocument();
    expect(getAggregatorToken()).toBeNull();
  });

  it("shows the 400, network and 500 messages without server text", async () => {
    failWith(400);
    renderApp("/aggregator/login");
    const user = await signIn("demo-aggregator", "demo-password");
    expect(await screen.findByText("The sign-in request was not valid. Check your entries and try again.")).toBeInTheDocument();
    server.use(http.post(URL_PATH, () => HttpResponse.error()));
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Cannot reach the server. Check your connection and try again.")).toBeInTheDocument();
    failWith(500);
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Sign-in is unavailable right now. Please try again later.")).toBeInTheDocument();
    expect(screen.queryByText(/server text/)).not.toBeInTheDocument();
  });

  it("shows inline validation errors and sends nothing", async () => {
    let called = false;
    server.use(
      http.post(URL_PATH, () => {
        called = true;
        return HttpResponse.error();
      }),
    );
    const user = userEvent.setup();
    renderApp("/aggregator/login");
    await user.click(await screen.findByRole("button", { name: "Sign in" }));
    expect(screen.getByText("Enter a username of 1 to 50 characters with no spaces.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();
    expect(screen.getByLabelText("Username")).toHaveAttribute("aria-invalid", "true");
    expect(called).toBe(false);
  });

  it("shows the session-ended notice after a session ended", async () => {
    setAggregatorSession({ token: "t", expiresAt: new Date(Date.now() + 60_000).toISOString() });
    clearAggregatorSession(true);
    renderApp("/aggregator/login");
    expect(await screen.findByText("Your session has ended. Please sign in again.")).toHaveAttribute("role", "status");
  });

  it("redirects an already signed-in visitor to the dashboard", async () => {
    seedAggregatorSession();
    renderApp("/aggregator/login");
    await screen.findByRole("heading", { name: "Network overview" });
    await waitFor(() => expect(currentLocation()).toBe("/aggregator/dashboard"));
  });
});
