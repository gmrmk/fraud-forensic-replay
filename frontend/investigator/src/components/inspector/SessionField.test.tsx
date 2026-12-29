import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SessionField } from "./SessionField";
import { usePivotData } from "../../store/pivot-data";
import { useMatches } from "../../store/matches";
import type { AccountEvent, LoginEvent, Transfer } from "../../types";

function fakeLogin(session_id: string, id: string): LoginEvent {
  return {
    id, account_id: "a", timestamp: "2026-05-25T10:07:00-05:00",
    ip: "192.0.2.1", ip_country: "US", ip_lat: 0, ip_lng: 0,
    ip_type: "residential", ip_asn: "AS1", ip_reputation: 90,
    device_fp: "dev", user_agent: "ua", outcome: "success",
    session_id, two_fa_used: 0,
    device_first_seen_at: "2026-01-01T00:00:00-05:00",
    device_trust: "known", auth_method: "password", challenge_reason: null,
  };
}

function fakeEvent(session_id: string, id: string): AccountEvent {
  return {
    id, account_id: "a", timestamp: "2026-05-25T10:14:00-05:00",
    kind: "profile_change", field: "email", old_value: "a", new_value: "b",
    payee_id: null, session_id, is_fraud: 1,
  };
}

function fakeTransfer(session_id: string, id: string): Transfer {
  return {
    id, account_id: "a", timestamp: "2026-05-25T10:36:00-05:00",
    amount: 4200, payee_id: "p", rail: "wire", status: "sent",
    decline_reason: null, session_id, is_fraud: 1,
  };
}

describe("SessionField", () => {
  beforeEach(() => {
    usePivotData.setState({ logins: [], accountEvents: [], transfers: [] });
    useMatches.setState({ active: null });
  });

  it("the Session row starts with the session icon", () => {
    const { container } = render(<SessionField sessionId="sess_x" />);
    const label = container.querySelector("span.float-left") as HTMLElement;
    expect(label.querySelector("svg.lucide-cookie")).not.toBeNull();
    expect(label.getAttribute("data-tip")).toBe("Session");
  });

  it("renders a hyphen and no button for a null session", () => {
    render(<SessionField sessionId={null} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("-")).toBeTruthy();
  });

  it("opens the session's Matches on click and closes them on the next", () => {
    render(<SessionField sessionId="sess_x" />);
    const button = screen.getByRole("button", { name: "Open session thread sess_x" });
    expect(button.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(button);
    const active = useMatches.getState().active;
    expect(active?.mode === "field" && active.field).toBe("session_id");
    expect(active?.mode === "field" && active.value).toBe("sess_x");
    expect(button.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(button);
    expect(useMatches.getState().active).toBeNull();
    expect(button.getAttribute("aria-pressed")).toBe("false");
  });

  it("reflects aria-pressed=true when this session is the active one", () => {
    useMatches.getState().open("session_id", "sess_active");
    render(<SessionField sessionId="sess_active" />);
    expect(
      screen.getByRole("button", { name: "Close session thread sess_active" }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("G1: aria-label carries the purpose (off the hover-title) and flips Open/Close with state", () => {
    const { unmount } = render(<SessionField sessionId="sess_x" />);
    // at rest: an Open label, and no box of its own: the count beside it is the cue, as for every other value
    const rest = screen.getByRole("button", { name: "Open session thread sess_x" });
    expect(rest.className).not.toMatch(/border|bg-/);
    unmount();
    // active: the label flips to Close
    useMatches.getState().open("session_id", "sess_x");
    render(<SessionField sessionId="sess_x" />);
    expect(screen.getByRole("button", { name: "Close session thread sess_x" })).toBeTruthy();
  });

  it("shows the app's own tooltip, not the browser's, and it is read once", () => {
    render(<SessionField sessionId="sess_x" />);
    const button = screen.getByRole("button", { name: "Open session thread sess_x" });
    expect(button.getAttribute("data-tip")).toBe("Open session thread sess_x");
    expect(button.hasAttribute("title")).toBe(false);
    expect(button.hasAttribute("aria-description")).toBe(false);
  });

  it("carries the clip-safe inset focus ring", () => {
    render(<SessionField sessionId="sess_x" />);
    const button = screen.getByRole("button", { name: "Open session thread sess_x" });
    expect(button.className).toContain("focus:outline-none");
    expect(button.className).toContain("focus-visible:ring-1");
    expect(button.className).toContain("focus-visible:ring-inset");
    expect(button.className).toContain("focus-visible:ring-accent");
  });

  it("renders no MatchBadge when the pivot data store is empty", () => {
    render(<SessionField sessionId="sess_x" />);
    expect(screen.queryByRole("button", { name: /Open matches/ })).toBeNull();
  });

  it("renders a MatchBadge counting all same-session events across kinds", () => {
    usePivotData.setState({
      logins: [fakeLogin("sess-takeover", "l1"), ...Array.from({ length: 12 }, (_, i) => fakeLogin(`s-${i}`, `l${i + 2}`))],
      accountEvents: [fakeEvent("sess-takeover", "e1"), fakeEvent("sess-takeover", "e2")],
      transfers: [fakeTransfer("sess-takeover", "t1"), fakeTransfer("sess-takeover", "t2")],
    });
    render(<SessionField sessionId="sess-takeover" />);
    const badge = screen.getByRole("button", {
      name: "Open matches for session_id=sess-takeover (5 matches)",
    });
    expect(badge.textContent).toBe("×5");
    expect(badge.getAttribute("data-tone")).toBe("red");
  });

  it("gives a baseline-sized session a cyan badge", () => {
    usePivotData.setState({
      logins: [fakeLogin("s-1", "l1"), fakeLogin("s-2", "l2"), fakeLogin("s-3", "l3")],
      accountEvents: [],
      transfers: [],
    });
    render(<SessionField sessionId="s-1" />);
    const badge = screen.getByRole("button", { name: /Open matches for session_id=s-1/ });
    expect(badge.getAttribute("data-tone")).toBe("cyan");
  });

  it("badge click opens the matches store for session_id", () => {
    useMatches.setState({ active: null });
    usePivotData.setState({
      logins: [fakeLogin("sess-takeover", "l1")],
      accountEvents: [],
      transfers: [],
    });
    render(<SessionField sessionId="sess-takeover" />);
    fireEvent.click(screen.getByRole("button", { name: /Open matches/ }));
    const active = useMatches.getState().active;
    expect(active?.mode).toBe("field");
    expect(active?.mode === "field" && active.field).toBe("session_id");
    expect(active?.mode === "field" && active.value).toBe("sess-takeover");
  });

  it("ERR-064: clicking the ×N badge while its session's Matches is open closes it", () => {
    useMatches.setState({
      active: { mode: "field", field: "session_id", value: "sess-takeover" },
    });
    usePivotData.setState({
      logins: [fakeLogin("sess-takeover", "l1")],
      accountEvents: [],
      transfers: [],
    });
    render(<SessionField sessionId="sess-takeover" />);

    fireEvent.click(screen.getByRole("button", { name: /Open matches/ }));

    expect(useMatches.getState().active).toBeNull();
  });

  it("ERR-064: clicking the ×N badge while CLOSED still opens the thread (unchanged)", () => {
    useMatches.setState({ active: null });
    usePivotData.setState({
      logins: [fakeLogin("sess-takeover", "l1")],
      accountEvents: [],
      transfers: [],
    });
    render(<SessionField sessionId="sess-takeover" />);
    fireEvent.click(screen.getByRole("button", { name: /Open matches/ }));
    const active = useMatches.getState().active;
    expect(active?.mode === "field" && active.value).toBe("sess-takeover");
  });
});
