import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import type { DraftResult } from "../src/api.js";
import { App } from "../src/App.js";
import { isWebUrl } from "../src/components/ReportDetail.js";
import { mockServer } from "./mock-server.js";

const draftedResult: DraftResult = {
  status: "drafted",
  draft: "Vielen Dank für Ihre Meldung. Sperrmüll können Sie online anmelden.",
  model: "gemini-3.8-flash",
  guard: { verdict: "pass", findings: [] },
  sources: [
    {
      url: "https://www.stadt-koeln.de/artikel/06968/index.html",
      title: "Sperrmüll",
      citedText: "Sperrmüll können Sie online anmelden.",
      fetchedAt: "2026-11-20T10:00:00.000Z",
    },
  ],
};

async function openFirstReport() {
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByRole("button", { name: /Wilder Müll/ }));
  await screen.findByRole("article", { name: "Report" });
  return user;
}

describe("App", () => {
  it("shows where the data comes from and when it was imported", async () => {
    render(<App />);
    expect(await screen.findByText(/data as of 25\.11\.2026/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "sags-uns.stadt-koeln.de" })).toBeInTheDocument();
  });

  it("lists reports and opens one", async () => {
    await openFirstReport();
    expect(screen.getByText("Sperrmüll an der Ecke, seit einer Woche.")).toBeInTheDocument();
    expect(screen.getByText(/Venloer Str\. 1/)).toBeInTheDocument();
  });

  it("shows the draft next to the passages it cites", async () => {
    mockServer.use(http.post("/api/reports/:id/draft", () => HttpResponse.json(draftedResult)));
    const user = await openFirstReport();

    await user.click(screen.getByRole("button", { name: "Draft reply" }));

    expect(await screen.findByText(/Vielen Dank für Ihre Meldung/)).toBeInTheDocument();
    const sources = screen.getByRole("complementary", { name: "Sources" });
    expect(within(sources).getByRole("link", { name: "Sperrmüll" })).toHaveAttribute(
      "href",
      "https://www.stadt-koeln.de/artikel/06968/index.html",
    );
    expect(within(sources).getByText("Sperrmüll können Sie online anmelden.")).toBeInTheDocument();
    expect(screen.getByText(/never sent anywhere/)).toBeInTheDocument();
  });

  it("warns when the guard flags the draft", async () => {
    const flagged: DraftResult = {
      ...draftedResult,
      guard: { verdict: "flagged", findings: ["Phone number not in the sources: 0221 123"] },
    };
    mockServer.use(http.post("/api/reports/:id/draft", () => HttpResponse.json(flagged)));
    const user = await openFirstReport();

    await user.click(screen.getByRole("button", { name: "Draft reply" }));

    expect(await screen.findByText(/Phone number not in the sources/)).toBeInTheDocument();
  });

  it("explains when no service page matches", async () => {
    mockServer.use(
      http.post("/api/reports/:id/draft", () =>
        HttpResponse.json({ status: "no_source", draft: null, sources: [] }),
      ),
    );
    const user = await openFirstReport();

    await user.click(screen.getByRole("button", { name: "Draft reply" }));

    expect(await screen.findByText(/No listed service page matches/)).toBeInTheDocument();
  });

  it("says when drafting is not configured", async () => {
    mockServer.use(
      http.post("/api/reports/:id/draft", () =>
        HttpResponse.json({ error: "Drafting is not configured" }, { status: 503 }),
      ),
    );
    const user = await openFirstReport();

    await user.click(screen.getByRole("button", { name: "Draft reply" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/not configured on this server/);
  });

  it("shows an error when reports cannot be loaded", async () => {
    mockServer.use(
      http.get("/api/reports", () => HttpResponse.json({ error: "boom" }, { status: 500 })),
    );
    render(<App />);
    expect(await screen.findByText(/Could not load reports: boom/)).toBeInTheDocument();
  });

  it("asks for the filtered page when a category is picked", async () => {
    const requestedCategories: (string | null)[] = [];
    mockServer.use(
      http.get("/api/reports", ({ request }) => {
        requestedCategories.push(new URL(request.url).searchParams.get("category"));
        return HttpResponse.json({ reports: [], total: 0, page: 1, pageSize: 25 });
      }),
    );
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole("option", { name: "Wilder Müll (1)" });

    await user.selectOptions(screen.getByLabelText("Category"), "Wilder Müll");

    expect(await screen.findByText("No reports match this filter.")).toBeInTheDocument();
    expect(requestedCategories).toContain("Wilder Müll");
  });
});

describe("isWebUrl", () => {
  it("accepts http and https only", () => {
    expect(isWebUrl("https://sags-uns.stadt-koeln.de/photo.jpg")).toBe(true);
    expect(isWebUrl("javascript:alert(1)")).toBe(false);
    expect(isWebUrl("data:text/html,hi")).toBe(false);
  });
});
