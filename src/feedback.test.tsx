// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Feedback } from "./feedback";
import Home from "./app/page";

vi.mock("./account", () => ({
  isConfigured: () => false,
  getAccount: async () => null,
}));
afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, "share");
  Reflect.deleteProperty(navigator, "clipboard");
});
const copyButton = () =>
  screen.getByRole("button", { name: "Copy reply" }) as HTMLButtonElement;
const reply = () =>
  screen.getByLabelText("Your feedback reply") as HTMLTextAreaElement;
const type = (question: string, value: string) =>
  fireEvent.change(screen.getByLabelText(question), { target: { value } });
function open() {
  render(<Feedback back={() => {}} dashboard={false} />);
}

it("disables empty or whitespace-only feedback and permits a rating alone", () => {
  open();
  expect(screen.queryByText("Share")).toBeNull();
  expect(copyButton().disabled).toBe(true);
  type("What worked well?", " \n ");
  expect(reply().value).toBe("");
  fireEvent.click(screen.getByLabelText("4"));
  expect(reply().value).toBe("Airlog beta feedback\n\nOverall rating: 4/5");
  fireEvent.click(screen.getByText("Clear rating"));
  expect(copyButton().disabled).toBe(true);
});
it("copies only explicit answers, preserves a draft on tab switches and resets on exit", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  render(<Home />);
  fireEvent.click(screen.getByText("Explore demo"));
  fireEvent.click(screen.getByText("Feedback"));
  type("What worked well?", " Map ");
  type("Where did you get stuck?", "Editing");
  type("What would you change?", "Bigger labels");
  const expected =
    "Airlog beta feedback\n\nWhat worked well?\nMap\n\nWhere did you get stuck?\nEditing\n\nWhat would you change?\nBigger labels";
  expect(reply().value).toBe(expected);
  expect(writeText).not.toHaveBeenCalled();
  fireEvent.click(copyButton());
  await screen.findByText(/Copied\./);
  expect(writeText).toHaveBeenCalledWith(expected);
  fireEvent.click(screen.getByText("Back to passport"));
  fireEvent.click(screen.getByText("Feedback"));
  expect(reply().value).toBe(expected);
  fireEvent.click(screen.getByText("Exit demo"));
  fireEvent.click(screen.getByText("Feedback"));
  expect(reply().value).toBe("");
});
it.each(["blocked", "missing"])(
  "falls back to manual selection when clipboard is %s",
  async (mode) => {
    if (mode === "blocked")
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: vi.fn().mockRejectedValue(new Error("blocked")) },
        configurable: true,
      });
    open();
    type("What worked well?", "Calendar");
    fireEvent.click(copyButton());
    await screen.findByText(/Automatic copy is unavailable/);
    expect(reply().selectionStart).toBe(0);
    expect(reply().selectionEnd).toBe(reply().value.length);
    expect(screen.queryByText(/^Copied/)).toBeNull();
  },
);
it.each(["ok", "AbortError", "NotAllowedError"])(
  "hands only preview text to native share: %s",
  async (result) => {
    const share = vi.fn(async () => {
      if (result !== "ok") throw new DOMException("test", result);
    });
    Object.defineProperty(navigator, "share", {
      value: share,
      configurable: true,
    });
    open();
    type("What would you change?", "Nothing");
    fireEvent.click(screen.getByText("Share"));
    await screen.findByText(
      result === "ok"
        ? /Share sheet closed/
        : result === "AbortError"
          ? /Sharing cancelled/
          : /Sharing unavailable/,
    );
    expect(share).toHaveBeenCalledWith({
      text: "Airlog beta feedback\n\nWhat would you change?\nNothing",
    });
    expect(copyButton().disabled).toBe(false);
    expect(screen.getByRole("status").textContent).not.toMatch(
      /sent|delivered/i,
    );
  },
);
