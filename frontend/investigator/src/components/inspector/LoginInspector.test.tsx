import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { useNavigation } from "../../store/navigation";
import { render, screen, fireEvent } from "@testing-library/react";
import { LoginInspector } from "./LoginInspector";
import { useMatches } from "../../store/matches";
import { usePivotData } from "../../store/pivot-data";
import { useSchema } from "../../store/schema";
import type { LoginEvent } from "../../types";
import { act as press } from "@testing-library/react";
import { useClockForm } from "../../store/clock-form";

function makeLogin(overrides: Partial<LoginEvent> = {}): LoginEvent {
  return {
    id: "login_test_1",
    account_id: "acct_test_1",
    timestamp: "2026-06-08T15:30:00Z",
    ip: "203.0.113.7",
    ip_country: "US",
    ip_lat: 29.7604,
    ip_lng: -95.3698,
    device_fp: "fp_test_device",
    user_agent: "Mozilla/5.0 (Test) Engine/537.36",
    outcome: "success",
    two_fa_used: 0,
    session_id: "sess_login_test",
    ip_type: "residential",
    ip_asn: "AS64496 Quiltide",
    ip_reputation: 92,
    device_first_seen_at: "2026-01-04",
    device_trust: "known",
    auth_method: "password",
    challenge_reason: null,
    ...overrides,
  };
}

describe("LoginInspector session button", () => {
  beforeEach(() => {
    useMatches.setState({ active: null });
    usePivotData.setState({ logins: [], accountEvents: [], transfers: [] });
  });

  it("opens the session's Matches on click, reflects aria-pressed, and closes them on the next", () => {
    const login = makeLogin();
    render(<LoginInspector login={login} logins={[login]} />);

    const button = screen.getByRole("button", { name: "Open session thread sess_login_test" });
    expect(button.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(button);
    expect(useMatches.getState().active).toMatchObject({ mode: "field", field: "session_id", value: "sess_login_test" });
    expect(button.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(button);
    expect(useMatches.getState().active).toBeNull();
  });

  it("has a clip-safe keyboard focus indicator (inset ring survives the truncate wrapper's overflow:hidden)", () => {
    const login = makeLogin();
    render(<LoginInspector login={login} logins={[login]} />);

    const button = screen.getByRole("button", { name: "Open session thread sess_login_test" });
    // Codebase focus convention (TargetButton), made clip-safe:
    // a default ring paints OUTSIDE the border box and is clipped by
    // InspectorField's `truncate` wrapper; `ring-inset` paints inside.
    expect(button.className).toContain("focus:outline-none");
    expect(button.className).toContain("focus-visible:ring-1");
    expect(button.className).toContain("focus-visible:ring-inset");
    expect(button.className).toContain("focus-visible:ring-accent");
  });
});

describe("LoginInspector defects", () => {
  beforeEach(() => {
    useMatches.setState({ active: null });
    usePivotData.setState({ logins: [], accountEvents: [], transfers: [] });
  });

  it("ERR-065: humanizes device First seen instead of a raw ISO timestamp", () => {
    const login = makeLogin({ device_first_seen_at: "2026-05-25T10:07:00-05:00" });
    render(<LoginInspector login={login} logins={[login]} />);
    // The raw ISO string must never appear verbatim in the panel.
    expect(screen.queryByText("2026-05-25T10:07:00-05:00")).toBeNull();
    expect(screen.queryByText(/2026-05-25T/)).toBeNull();
  });

  it("ERR-054: a common/benign ASN does not render the anomaly (red) tone", () => {
    // A realistic peer spread: several distinct ASNs, each with a normal
    // handful of logins, and the inspected ASN sitting right in that
    // normal range - not a lone signature.
    const shared = "AS64496 Quiltide";
    const logins = [
      makeLogin({ id: "l1", ip_asn: shared }),
      makeLogin({ id: "l2", ip_asn: shared }),
      makeLogin({ id: "l3", ip_asn: shared }),
      makeLogin({ id: "l4", ip_asn: "AS-peer-1" }),
      makeLogin({ id: "l5", ip_asn: "AS-peer-1" }),
      makeLogin({ id: "l6", ip_asn: "AS-peer-1" }),
      makeLogin({ id: "l7", ip_asn: "AS-peer-2" }),
      makeLogin({ id: "l8", ip_asn: "AS-peer-2" }),
      makeLogin({ id: "l9", ip_asn: "AS-peer-2" }),
    ];
    usePivotData.setState({ logins });
    render(<LoginInspector login={logins[0]} logins={logins} />);
    const badge = screen.getByRole("button", {
      name: /Open matches for ip_asn=AS64496 Quiltide/,
    });
    expect(badge.getAttribute("data-tone")).not.toBe("red");
  });

  it("ERR-054: a common/benign device fingerprint does not render the anomaly (red) tone", () => {
    const shared = "fp_test_device";
    const logins = [
      makeLogin({ id: "l1", device_fp: shared }),
      makeLogin({ id: "l2", device_fp: shared }),
      makeLogin({ id: "l3", device_fp: shared }),
      makeLogin({ id: "l4", device_fp: "fp-peer-1" }),
      makeLogin({ id: "l5", device_fp: "fp-peer-1" }),
      makeLogin({ id: "l6", device_fp: "fp-peer-1" }),
      makeLogin({ id: "l7", device_fp: "fp-peer-2" }),
      makeLogin({ id: "l8", device_fp: "fp-peer-2" }),
      makeLogin({ id: "l9", device_fp: "fp-peer-2" }),
    ];
    usePivotData.setState({ logins });
    render(<LoginInspector login={logins[0]} logins={logins} />);
    const badge = screen.getByRole("button", {
      name: /Open matches for device_fp=fp_test_device/,
    });
    expect(badge.getAttribute("data-tone")).not.toBe("red");
  });
});

// Ship list entry 30: every attribute row starts with the library icon of its field id, inside the
// label's own span and before its words.
describe("LoginInspector row icons", () => {
  beforeEach(() => {
    useMatches.setState({ active: null });
    usePivotData.setState({ logins: [], accountEvents: [], transfers: [] });
  });

  it("every attribute row starts with its icon", () => {
    // An earlier login on the account from the same device, and a challenge reason, so every
    // conditional row and the From this device section are drawn.
    const earlier = makeLogin({ id: "l0", timestamp: "2026-06-08T10:00:00Z" });
    const login = makeLogin({ id: "l1", challenge_reason: "new_device", two_fa_used: 1 });
    const { container } = render(<LoginInspector login={login} logins={[earlier, login]} />);
    const labels = container.querySelectorAll("span.float-left");
    expect(labels.length).toBe(17);
    for (const label of labels) expect(label.querySelector("svg.lucide"), label.textContent ?? "").not.toBeNull();
    const TABLE: readonly (readonly [string | RegExp, string])[] = [
      ["Outcome", "split"],
      ["2FA", "rectangle-ellipsis"],
      ["Time", "clock"],
      [/prior login$/, "door-closed"],
      ["IP", "ethernet-port"],
      ["IP reputation", "star-half"],
      ["ASN", "router"],
      ["Type", "wifi"],
      ["Country", "globe"],
      ["Location", "move-vertical"],
      ["Fingerprint", "smartphone"],
      ["Trust level", "handshake"],
      ["First seen", "smartphone-charging"],
      ["Auth method", "lock-keyhole"],
      ["Challenge reason", "message-circle-question-mark"],
      ["Session", "cookie"],
      ["User agent", "monitor-cog"],
    ];
    for (const [label, icon] of TABLE) {
      const words = screen.getAllByText(label)[0];
      // An attribute that has Matches carries its icon inside a button.
      const head = (words.parentElement as HTMLElement).firstElementChild as Element;
      const first = head.matches("button") ? (head.firstElementChild as Element) : head;
      expect(first.classList.contains(`lucide-${icon}`), `${String(label)} -> ${icon}`).toBe(true);
    }
    expect(screen.getByText("From This Device").querySelector("svg")).toBeNull();
  });
});
describe("LoginInspector under the clock's switch", () => {
  it("writes the time and the device's first sight in 24 hour form", () => {
    const login = makeLogin({ device_first_seen_at: "2026-06-07T23:05:00Z" });
    const { container } = render(<LoginInspector login={login} logins={[login]} />);
    expect(container.textContent).toContain("Mon, Jun 8 at 10:30 AM");
    press(() => useClockForm.setState({ h24: true }));
    expect(container.textContent).toContain("Mon, Jun 8 at 10:30");
    expect(container.textContent).toContain("Sun, Jun 7 at 18:05");
    expect(container.textContent).not.toMatch(/:\d\d[ap]\b/);
    press(() => useClockForm.setState({ h24: false }));
  });
});

describe("LoginInspector in plain words", () => {
  it("writes the sign-in method and the history outcomes out in words", () => {
    const earlier = makeLogin({ id: "l0", timestamp: "2026-06-08T10:00:00Z", outcome: "success" });
    const login = makeLogin({ id: "l1", auth_method: "password+otp", two_fa_used: 1 });
    render(<LoginInspector login={login} logins={[earlier, login]} />);
    expect(screen.getByText("Password and one-time code")).toBeInTheDocument();
    expect(screen.queryByText("success")).toBeNull();
    expect(screen.getByText("2FA")).toBeInTheDocument();
  });

  it("prints no 2FA row when no second factor was used", () => {
    render(<LoginInspector login={makeLogin({ two_fa_used: 0 })} logins={[]} />);
    expect(screen.queryByText("2FA")).toBeNull();
  });

  it("labels the moment Time", () => {
    render(<LoginInspector login={makeLogin()} logins={[]} />);
    expect(screen.getByText("Time").closest("div")?.textContent).toMatch(/^Time:\s+Mon, Jun 8 at 10:30 AM$/);
    expect(screen.queryByText("Posted")).toBeNull();
  });
});

describe("LoginInspector network and device", () => {
  it("gives the address's reputation a named row and nothing beside the title", () => {
    render(<LoginInspector login={makeLogin({ ip_reputation: 20 })} logins={[]} />);
    expect(screen.getByText("IP reputation").closest("div")?.textContent).toMatch(/^IP reputation:\s+20 of 100$/);
    expect((screen.getByText("Network").parentElement as HTMLElement).children).toHaveLength(1);
  });

  it("prints the whole user agent", () => {
    const user_agent = `Mozilla/5.0 (${"long ".repeat(20)}) Browser/17.4`;
    const { container } = render(<LoginInspector login={makeLogin({ user_agent })} logins={[]} />);
    expect(container.textContent).toContain(user_agent);
  });

  it("caps the history of the device, and a line opens its sign-in", () => {
    const navigate = vi.fn();
    useNavigation.setState({ navigate });
    const earlier = Array.from({ length: 7 }, (_, i) => makeLogin({ id: `l${i}`, timestamp: `2026-06-0${i + 1}T10:00:00Z` }));
    const login = makeLogin({ id: "now" });
    const { container } = render(<LoginInspector login={login} logins={[...earlier, login]} />);
    expect(container.querySelectorAll("[data-record-id]")).toHaveLength(5);
    expect(screen.getByRole("button", { name: "Show more" })).toBeInTheDocument();
    fireEvent.click(container.querySelector('[data-record-id="l6"]') as HTMLElement);
    expect(navigate).toHaveBeenCalledWith({ kind: "login", login: earlier[6] });
  });
});

describe("LoginInspector network type", () => {
  const declare = (pivotable: string[]) =>
    useSchema.setState({ nodes: [{ kind: "login", label: "Login", palette: "#fff", source: "sqlite", primary: "", secondary: "", pivotable }] });
  afterEach(() => useSchema.setState({ nodes: [] }));

  it("has no count and no button in a story whose manifest does not list it", () => {
    declare(["ip_asn"]);
    const logins = [makeLogin({ id: "l1", ip_type: "vpn" })];
    usePivotData.setState({ logins });
    render(<LoginInspector login={logins[0]} logins={logins} />);
    expect(screen.queryByRole("button", { name: "Matches for Type" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Open matches for ip_type=vpn (1 matches)" })).toBeNull();
  });

  it("has a count and an icon that opens it", () => {
    declare(["ip_type"]);
    useMatches.setState({ active: null });
    const logins = [makeLogin({ id: "l1", ip_type: "vpn" }), makeLogin({ id: "l2", ip_type: "vpn" })];
    usePivotData.setState({ logins });
    render(<LoginInspector login={logins[0]} logins={logins} />);
    expect(screen.getByRole("button", { name: "Open matches for ip_type=vpn (2 matches)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Matches for Type" }));
    expect(useMatches.getState().active).toMatchObject({ field: "ip_type", value: "vpn" });
  });
});
