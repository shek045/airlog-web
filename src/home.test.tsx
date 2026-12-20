// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import Home from "./app/page";
import * as account from "./account";
import { scanGmail } from "./import";
import type { Flight } from "./model";

vi.mock("./account", () => ({
  getAccount: vi.fn(),
  isConfigured: () => true,
  loadFlights: vi.fn(),
  saveFlights: vi.fn(),
  getGmailToken: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("./import", async () => ({
  scanGmail: vi.fn(),
  mergeFlights: (await import("./import/reconcile")).mergeFlights,
}));

const manual: Flight = {
  id: "mine",
  date: "2025-03-10",
  from: "JFK",
  to: "LHR",
  number: "BA112",
  airline: "British Airways",
  status: "confirmed",
};
const addition: Flight = {
  ...manual,
  id: "new",
  from: "LHR",
  to: "JFK",
  date: "2025-03-14",
  number: "BA113",
};
beforeEach(() => {
  vi.resetAllMocks();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.mocked(account.getAccount).mockResolvedValue({
    id: "fake",
    email: "synthetic@example.invalid",
  });
  vi.mocked(account.loadFlights).mockResolvedValue([manual]);
  vi.mocked(account.getGmailToken).mockResolvedValue("mock");
});
afterEach(cleanup);

it("shows skipped-message totals even when no records were extracted", async () => {
  vi.mocked(scanGmail).mockImplementationOnce(
    async (_token, _progress, _signal, onSkipped) => {
      onSkipped?.(3);
      return [];
    },
  );
  render(<Home />);
  fireEvent.click(await screen.findByText("Import Gmail"));
  fireEvent.click(screen.getByText("Connect Gmail & scan"));
  await screen.findByText(/Skipped 3 messages/);
  expect((screen.getByText("Save import") as HTMLButtonElement).disabled).toBe(
    true,
  );
});

it("can cancel while waiting for authorization without saving", async () => {
  vi.mocked(account.getGmailToken).mockReturnValueOnce(new Promise(() => {}));
  render(<Home />);
  fireEvent.click(await screen.findByText("Import Gmail"));
  fireEvent.click(screen.getByText("Connect Gmail & scan"));
  fireEvent.click(screen.getByText("Cancel scan"));
  await screen.findByText(/Import cancelled/);
  expect(scanGmail).not.toHaveBeenCalled();
  expect(account.saveFlights).not.toHaveBeenCalled();
});

it.each(["Retry", "Sign out"])(
  "offers %s on an unverifiable session, without claiming sign-in",
  async (action) => {
    vi.mocked(account.getAccount)
      .mockRejectedValueOnce(new Error("503"))
      .mockResolvedValueOnce(null);
    render(<Home />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toContain("signed in");
    expect(screen.queryByText("Sign in")).toBeNull();
    fireEvent.click(screen.getByText(action));
    await screen.findByText("Explore demo");
    expect(account.loadFlights).not.toHaveBeenCalled();
    if (action === "Sign out") expect(account.signOut).toHaveBeenCalledOnce();
  },
);

it.each(["Retry", "Sign out"])(
  "keeps a signed-in load error read-only and offers %s",
  async (action) => {
    vi.mocked(account.loadFlights).mockRejectedValueOnce(new Error("offline"));
    render(<Home />);
    await screen.findByRole("alert");
    expect(screen.queryByText("Sign in")).toBeNull();
    expect(screen.queryByText("Add flight")).toBeNull();
    expect(screen.queryByText("Import Gmail")).toBeNull();
    fireEvent.click(screen.getByText(action));
    if (action === "Retry") await screen.findByText("Add flight");
    else {
      await screen.findByText("Sign in");
      expect(account.signOut).toHaveBeenCalledOnce();
    }
    expect(account.saveFlights).not.toHaveBeenCalled();
  },
);

it.each([false, true])(
  "only applies a matching cancellation when approved: %s",
  async (apply) => {
    const imported = { ...manual, bookingKey: "a".repeat(64) };
    vi.mocked(account.loadFlights).mockResolvedValueOnce([imported]);
    vi.mocked(scanGmail).mockResolvedValue([
      { ...imported, status: "cancelled" },
      addition,
    ]);
    render(<Home />);
    fireEvent.click(await screen.findByText("Import Gmail"));
    fireEvent.click(screen.getByText("Connect Gmail & scan"));
    await screen.findByText("Save import");
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("Before");
    expect(dialog.textContent).toContain("After");
    expect(dialog.textContent).toContain("confirmed");
    expect(dialog.textContent).toContain("cancelled");
    const approval = screen.getByRole("checkbox") as HTMLInputElement;
    expect(approval.checked).toBe(false);
    if (apply) fireEvent.click(approval);
    fireEvent.click(screen.getByText("Save import"));
    await waitFor(() =>
      expect(account.saveFlights).toHaveBeenCalledWith([
        { ...imported, status: apply ? "cancelled" : "confirmed" },
        addition,
      ]),
    );
  },
);

it("requires approval to downgrade a saved flight to review and keeps an unrelated manual entry", async () => {
  const another = { ...manual, id: "uncorroborated", date: "2024-03-10" };
  vi.mocked(account.loadFlights).mockResolvedValueOnce([manual, another]);
  vi.mocked(scanGmail).mockResolvedValue([
    { ...manual, id: "different", status: "cancelled" },
    { ...another, status: "cancelled" },
    addition,
  ]);
  render(<Home />);
  fireEvent.click(await screen.findByText("Import Gmail"));
  fireEvent.click(screen.getByText("Connect Gmail & scan"));
  const checkbox = (await screen.findByRole("checkbox")) as HTMLInputElement;
  expect(checkbox.checked).toBe(false);
  expect(screen.getByRole("dialog").textContent).toContain("review");
  fireEvent.click(screen.getByText("Save import"));
  await waitFor(() =>
    expect(account.saveFlights).toHaveBeenCalledWith([
      manual,
      another,
      addition,
    ]),
  );
});
