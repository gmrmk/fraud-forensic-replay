/** An open Matches in the left list: its head, its rows, a long set and a rule. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MatchList } from "./MatchList";
import { SEED_FIELD_LABELS } from "./MatchHead";
import { useTerminalRows } from "./terminal-rows";
import { AuthInspector } from "../inspector/AuthInspector";
import { LoginInspector } from "../inspector/LoginInspector";
import { TransferInspector } from "../inspector/TransferInspector";
import type { Decision } from "../../lib/decisions";
import type { Entity } from "../../lib/entity";
import type { ScenarioNode } from "../../lib/scenarios";
import { manifestRowToEntity } from "../../lib/adapters/manifest-row";
import { verdictNode } from "../../lib/verdict-fixtures";
import { useClockForm } from "../../store/clock-form";
import { useDecisionData } from "../../store/decision-data";
import { useMatches } from "../../store/matches";
import { useNavigation } from "../../store/navigation";
import { usePivotData } from "../../store/pivot-data";
import { usePlayhead } from "../../store/playhead";
import { useSchema } from "../../store/schema";
import { useSelection } from "../../store/selection";
import { useTagMenu } from "../../store/tag-menu";
import { useTheme } from "../../store/theme";
import { storyInk } from "../../theme/kind-ink";
import type { AccountEvent, LoginEvent, Transaction, Transfer } from "../../types";

const tx = (over: Partial<Transaction> = {}): Transaction => ({
  id: "tx-1", card_id: "c1", account_id: "a1",
  amount: 580.4, merchant_name: "Tidewater Trust Bank ATM", merchant_lat: 6.5, merchant_lng: 3.4,
  merchant_country: "NG", mcc: "5411", category: "g",
  timestamp: "2026-05-26T22:18:00Z", is_card_present: 1, is_fraud: 1,
  balance_after: 0, auth_response_code: "00", pos_entry_mode: "chip_fallback_swipe",
  network_ref_number: "NRN8800STB", terminal_id: "ZAM-2871174", acquirer: "Sorrelwick Switch",
  auth_source: "stip", risk_score: 942, is_3ds: 0, currency: "NGN",
  ...over,
});
const login: LoginEvent = {
  id: "l-1", account_id: "a1", timestamp: "2026-05-25T10:07:00-05:00",
  ip: "192.0.2.1", ip_country: "US", ip_lat: 1, ip_lng: 1,
  ip_type: "datacenter", ip_asn: "AS64499 Quiltide", ip_reputation: 29,
  device_fp: "Handset-9f2", user_agent: "ua", outcome: "challenge_passed",
  session_id: "sess-takeover", two_fa_used: 1,
  device_first_seen_at: "2026-05-25T10:07:00-05:00",
  device_trust: "new", auth_method: "password", challenge_reason: null,
};
const change: AccountEvent = {
  id: "ae-1", account_id: "a1", timestamp: "2026-05-25T10:14:00-05:00",
  kind: "profile_change", field: "email", old_value: "a", new_value: "b",
  payee_id: null, session_id: "sess-takeover", is_fraud: 1,
};
const wire: Transfer = {
  id: "tr-1", account_id: "a1", timestamp: "2026-05-25T10:36:00-05:00",
  amount: 4200, payee_id: "p1", rail: "wire", status: "sent",
  decline_reason: null, session_id: "sess-takeover", is_fraud: 1,
};
const own = (id: string, minute: number, primary = id, secondary = "seat-1, Amsterdam"): Entity => ({
  id, kind: "key_event", timestamp: Date.parse("2026-05-20T12:00:00Z") + minute * 60_000, coords: { lat: 52, lng: 4 },
  fields: { ip_asn: "AS64498 Cloud region", org_id: "org-1" },
  displayMetadata: { primaryLabel: primary, secondaryLabel: secondary, paletteKind: "key_event", pivotableFields: ["ip_asn"] },
});

const node = (kind: string, label: string, palette = "#f5a623") => ({ kind, label, palette, source: "sql", primary: "", secondary: "", pivotable: [] }) as unknown as ScenarioNode;
const NODES = [
  node("auth", "Authorization"), node("fraud", "Fraud"), node("login", "Login"),
  node("account_event", "Account event"), node("transfer", "Transfer"), node("key_event", "Key event"),
];

const RULE: Decision = {
  id: "d-1",
  rule: { id: "r", label: "account-takeover", kind: "login-anomaly", sop: { what: "A login from a device this account had never used." } },
  subjectPathKind: "login",
  triggerEntityIds: ["l-1"],
  inputs: [{ label: "Sign-in network", value: "AS64499 Quiltide", field: "ip_asn" }],
  thresholds: [],
  verdict: "ACCOUNT TAKEOVER",
  decision: "STEP-UP",
  severity: 0.9,
};

function load(data: { transactions?: Transaction[]; logins?: LoginEvent[]; accountEvents?: AccountEvent[]; transfers?: Transfer[]; entities?: Entity[] }) {
  usePivotData.setState({ transactions: [], logins: [], accountEvents: [], transfers: [], entities: [], ...data });
}
const open = (field: string, value: string) => act(() => useMatches.getState().open(field, value));
const list = () => document.querySelector<HTMLElement>("[data-match-list]")!;
const rows = () => [...document.querySelectorAll<HTMLElement>('[data-match-list] [role="button"][tabindex]')];
const head = () => document.querySelector<HTMLElement>("[data-match-head]")!;
const at = (iso: string) => usePlayhead.setState({ playhead: Date.parse(iso), minTime: 0, maxTime: Date.parse("2027-01-01T00:00:00Z") });

beforeEach(() => {
  useMatches.setState({ active: null });
  useSelection.setState({ selected: null });
  useNavigation.setState({ panTarget: null, zoomTarget: null, pulseEntityId: null, pulseToken: 0 });
  useSchema.setState({ nodes: NODES, matchNouns: { holders: [{ field: "card_id", one: "card", many: "cards" }], own: ["card_id"] } });
  useDecisionData.setState({ all: [RULE] });
  useTerminalRows.setState({ rows: {}, status: {} });
  useTagMenu.setState({ req: null });
  useClockForm.setState({ h24: false });
  useTheme.setState({ color: "quiet", theme: "dark" });
  at("2026-06-30T00:00:00Z");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const THREE = [
  tx({ id: "t-old", merchant_name: "Cobstead Grocers", timestamp: "2026-05-10T21:06:00-05:00", is_fraud: 0, auth_source: "issuer", risk_score: 31 }),
  tx({ id: "t-mid", merchant_name: "Garrmere Mall", timestamp: "2026-05-27T07:45:00-05:00" }),
  tx({ id: "t-new", merchant_name: "Heskford Lekki", timestamp: "2026-05-27T07:49:00-05:00" }),
];

describe("MatchList", () => {
  it("draws nothing while no Matches is open", () => {
    const { container } = render(<MatchList />);
    expect(container.firstChild).toBeNull();
  });

  it("lists the matches newest first, with a line where the day changes", () => {
    load({ transactions: THREE });
    at("2026-05-27T12:00:00-05:00");
    render(<MatchList />);
    open("pos_entry_mode", "chip_fallback_swipe");
    expect(rows().map((r) => /Heskford|Garrmere|Cobstead/.exec(r.textContent ?? "")?.[0])).toEqual(["Heskford", "Garrmere", "Cobstead"]);
    const days = [...list().querySelectorAll("[data-day]")];
    expect(days.map((d) => d.textContent)).toEqual(["Sunday, May 10"]);
    expect(days[0].nextElementSibling).toBe(rows()[2]);
  });

  it("says the merchant, the amount, the score, the source and the acquirer, and neither NRN nor terminal", () => {
    load({ transactions: THREE });
    render(<MatchList />);
    open("pos_entry_mode", "chip_fallback_swipe");
    const newest = rows()[0].textContent ?? "";
    for (const part of ["Heskford Lekki", "$580.40", "942", "STIP", "Sorrelwick Switch"]) expect(newest).toContain(part);
    expect(list().textContent).not.toMatch(/NRN8800STB|ZAM-2871174|column|Place/);
  });

  it("leaves a score of nothing out of the row", () => {
    load({ transactions: [tx({ risk_score: 0 })] });
    render(<MatchList />);
    open("pos_entry_mode", "chip_fallback_swipe");
    expect(screen.queryByText("0")).toBeNull();
  });

  it("names the card on a row only when the matches span cards", () => {
    load({ transactions: [tx({ id: "a", card_last_four: "4821" }), tx({ id: "b", card_id: "card-other" })] });
    render(<MatchList />);
    open("pos_entry_mode", "chip_fallback_swipe");
    expect(screen.getByText("card 4821")).toBeInTheDocument();
    expect(screen.getByText("card-other")).toBeInTheDocument();
    act(() => load({ transactions: [tx({ id: "a", card_last_four: "4821" })] }));
    expect(screen.queryByText("card 4821")).toBeNull();
  });

  it("calls each kind by the manifest's label, a login as Login", () => {
    load({ logins: [login], accountEvents: [change], transfers: [wire] });
    render(<MatchList />);
    open("session_id", "sess-takeover");
    const [sent, changed, signed] = rows().map((r) => r.textContent ?? "");
    expect(sent).toContain("Transfer");
    expect(signed).toContain("Login");
    expect(signed).toContain("Handset-9f2");
    expect(signed).toContain("Challenge passed");
    expect(changed).toMatch(/Email changed|email/);
    expect(list().textContent).not.toMatch(/LOGIN|PROFILE|TRANSFER|AUTH/);
    expect(head().textContent).toContain("3 matches");
  });

  it("strikes a refused amount and says so, and leaves a sent one alone", () => {
    load({ transactions: [tx({ amount: 1580.4, auth_response_code: "05" })] });
    render(<MatchList />);
    open("pos_entry_mode", "chip_fallback_swipe");
    expect(list().querySelector("s")?.textContent).toBe("$1,580.40");
    expect(rows()[0].textContent?.toLowerCase()).toContain("declined");
    act(() => load({ transactions: [tx({ amount: 1580.4 })] }));
    expect(list().querySelector("s")).toBeNull();
    expect(rows()[0].textContent).toContain("$1,580.40");
  });

  it("stands with no row for a value that no record holds", () => {
    load({ transactions: THREE });
    render(<MatchList />);
    open("acquirer", "NoMatch");
    expect(rows()).toEqual([]);
    expect(head().textContent).toContain("0 matches");
  });

  it("says Blocked on a blocked transfer and strikes its amount; a sent one has neither", () => {
    load({ transfers: [{ ...wire, id: "tr-stop", status: "blocked", timestamp: "2026-05-25T11:00:00-05:00" }, wire] });
    render(<MatchList />);
    open("session_id", "sess-takeover");
    const [blocked, sent] = rows();
    expect(blocked.querySelector("s")?.textContent).toBe("$4,200.00");
    expect(blocked.textContent?.toLowerCase()).toContain("blocked");
    expect(sent.querySelector("s")).toBeNull();
    expect(sent.textContent?.toLowerCase()).not.toContain("blocked");
  });

  it("writes a row's time in the clock's form", () => {
    load({ transactions: [tx()] });
    render(<MatchList />);
    open("pos_entry_mode", "chip_fallback_swipe");
    expect(list().textContent).toContain("5:18 PM");
    act(() => useClockForm.setState({ h24: true }));
    expect(list().textContent).toContain("17:18");
    expect(list().textContent).not.toContain("5:18 PM");
  });

  it("goes to a record at a press and at Enter, stays open, and opens the menu at a right press", () => {
    load({ transactions: THREE });
    render(<MatchList />);
    open("pos_entry_mode", "chip_fallback_swipe");
    fireEvent.click(rows()[0]);
    expect(useNavigation.getState().pulseEntityId).toBe("t-new");
    fireEvent.keyDown(rows()[1], { key: "Enter" });
    expect(useNavigation.getState().pulseEntityId).toBe("t-mid");
    fireEvent.contextMenu(rows()[2]);
    expect(useTagMenu.getState().req?.records).toEqual([{ kind: "auth", id: "t-old" }]);
    expect(useMatches.getState().active).not.toBeNull();
  });

  it("carries each row's record key, and shades the one the clock stands on", () => {
    load({ transactions: THREE });
    at("2026-05-27T07:46:00-05:00");
    render(<MatchList />);
    open("pos_entry_mode", "chip_fallback_swipe");
    expect(rows().map((r) => r.getAttribute("data-match-key"))).toEqual(["auth:t-new", "auth:t-mid", "auth:t-old"]);
    expect(rows().map((r) => r.getAttribute("aria-current"))).toEqual([null, "true", null]);
    expect(rows().map((r) => r.hasAttribute("data-later"))).toEqual([true, false, false]);
  });

  it("opens on the record in the Inspector, and follows the clock once it moves", () => {
    load({ transactions: THREE });
    at("2026-06-01T00:00:00Z");
    useSelection.getState().selectTransaction(THREE[1]);
    render(<MatchList />);
    open("pos_entry_mode", "chip_fallback_swipe");
    expect(rows().map((r) => r.getAttribute("aria-current"))).toEqual([null, "true", null]);
    act(() => at("2026-06-02T00:00:00Z"));
    expect(rows().map((r) => r.getAttribute("aria-current"))).toEqual(["true", null, null]);
  });

  it("shades no row while the clock stands before the first match", () => {
    load({ transactions: THREE });
    at("2026-05-01T00:00:00-05:00");
    render(<MatchList />);
    open("pos_entry_mode", "chip_fallback_swipe");
    expect(rows().filter((r) => r.hasAttribute("aria-current"))).toEqual([]);
    expect(rows().every((r) => r.hasAttribute("data-later"))).toBe(true);
  });

  it("is one Tab stop, and the arrows move inside", () => {
    load({ transactions: THREE });
    at("2026-05-27T07:46:00-05:00");
    render(<MatchList />);
    open("pos_entry_mode", "chip_fallback_swipe");
    expect(rows().map((r) => r.tabIndex)).toEqual([-1, 0, -1]);
    act(() => rows()[1].focus());
    fireEvent.keyDown(rows()[1], { key: "ArrowDown" });
    expect(document.activeElement).toBe(rows()[2]);
    expect(rows().map((r) => r.tabIndex)).toEqual([-1, -1, 0]);
    fireEvent.keyDown(rows()[2], { key: "Home" });
    expect(document.activeElement).toBe(rows()[0]);
  });

  it("is named by the attribute and its value, and its cross closes it under the same name", () => {
    load({ transactions: THREE });
    render(<MatchList />);
    open("pos_entry_mode", "chip_fallback_swipe");
    const name = list().getAttribute("aria-label")!;
    expect(name).toMatch(/^POS [Ee]ntry /);
    expect(list()).toHaveAttribute("role", "region");
    fireEvent.click(screen.getByRole("button", { name: `Close ${name}` }));
    expect(useMatches.getState().active).toBeNull();
    expect(list()).toBeNull();
  });
});

describe("MatchList: the head", () => {
  it("shows no holders for a value of one holder", () => {
    load({ transactions: THREE });
    render(<MatchList />);
    open("card_id", "c1");
    expect(head().textContent).toContain("3 matches");
    expect(head().textContent).not.toMatch(/\d cards?/);
  });

  it("shows who holds a shared value", () => {
    load({ transactions: [...THREE, tx({ id: "other", card_id: "c2" })] });
    render(<MatchList />);
    open("pos_entry_mode", "chip_fallback_swipe");
    expect(head().textContent).toContain("4 matches");
    expect(head().textContent).toContain("2 cards");
  });

  it("lists one kind of a value and names it beside the count", () => {
    load({ transactions: THREE });
    render(<MatchList />);
    act(() => useMatches.getState().open("pos_entry_mode", "chip_fallback_swipe", "fraud"));
    expect(rows()).toHaveLength(2);
    expect(document.querySelector("[data-match-counts]")!.textContent).toBe("2 matchesFraud1 card");
    open("pos_entry_mode", "chip_fallback_swipe");
    expect(rows()).toHaveLength(3);
    expect(document.querySelector("[data-match-counts]")!.textContent).toBe("3 matches1 card");
  });

  it("names a seed field as the Inspector does and never by its code", () => {
    load({ logins: [login] });
    render(<MatchList />);
    open("ip_asn", "AS64499 Quiltide");
    expect(head().textContent).toContain("ASN");
    expect(head().textContent).toContain("AS64499 Quiltide");
    expect(head().textContent).not.toContain("ip_asn");
    expect(head().textContent).toContain("1 match");
  });

  it("names a story's own field as the Inspector writes it", () => {
    load({ entities: [own("k-1", 0)] });
    render(<MatchList />);
    open("ip_asn", "AS64498 Cloud region");
    expect(head().textContent).toContain("IP ASN");
  });

  it("writes a code value as words", () => {
    load({ transactions: [tx()] });
    render(<MatchList />);
    open("pos_entry_mode", "chip_fallback_swipe");
    expect(head().textContent).toContain("Chip fallback swipe");
  });

  it("holds the words the Inspector's rows hold for the seed fields", () => {
    const transfer = render(<TransferInspector transfer={wire} />);
    const said = [transfer.container.textContent ?? ""];
    transfer.unmount();
    const auth = render(<AuthInspector tx={tx({ is_fraud: 0 })} transactions={[tx()]} />);
    said.push(auth.container.textContent ?? "");
    auth.unmount();
    said.push(render(<LoginInspector login={login} logins={[login]} />).container.textContent ?? "");
    const all = said.join(" ");
    for (const field of ["card_id", "mcc", "merchant_name", "merchant_country", "pos_entry_mode", "terminal_id", "acquirer", "auth_source", "ip_asn", "ip_type", "device_fp", "session_id", "payee_id"]) {
      expect(all, field).toContain(`${SEED_FIELD_LABELS[field]}:`);
    }
  });
});

describe("MatchList: a terminal's rows of other cards", () => {
  const CPP = "ZEL-7731042";
  const visit = (id: string, merchant: string, card: string) => tx({ id, card_id: card, merchant_name: merchant, terminal_id: CPP, is_fraud: 0 });
  const focal = visit("v1", "Own Pump", "card-focal");
  const peers = [visit("v2", "Peer Pump A", "card-a"), visit("v3", "Peer Pump B", "card-b")];
  const reply = (ok: boolean, body: unknown) => vi.fn(() => Promise.resolve({ ok, json: () => Promise.resolve(body) } as Response));

  beforeEach(() => load({ transactions: [focal] }));

  it("lists the other cards' rows beside this card's and says they are all cards", async () => {
    const read = reply(true, [focal, ...peers]);
    vi.stubGlobal("fetch", read);
    render(<MatchList />);
    open("terminal_id", CPP);
    expect(read).toHaveBeenCalledWith(`/api/transactions?terminal_id=${CPP}`);
    expect(await screen.findByText("Peer Pump A")).toBeInTheDocument();
    expect(rows()).toHaveLength(3);
    expect(head().textContent).toContain("3 matches");
    expect(head().textContent).toContain("all cards");
    fireEvent.click(screen.getByText("Peer Pump A").closest('[role="button"]')!);
    expect(useNavigation.getState().pulseEntityId).toBe("v2");
  });

  it("says it is loading them until the read settles", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    render(<MatchList />);
    open("terminal_id", CPP);
    expect(head().textContent).toContain("1 match");
    expect(head().textContent).toContain("loading all cards");
  });

  it("says the read failed instead of passing this card's rows off as all", async () => {
    vi.stubGlobal("fetch", reply(false, {}));
    render(<MatchList />);
    open("terminal_id", CPP);
    expect(await screen.findByText("all cards unavailable")).toBeInTheDocument();
  });

  it("reads nothing and says nothing of cards for another field", () => {
    const read = reply(true, []);
    vi.stubGlobal("fetch", read);
    render(<MatchList />);
    open("mcc", "5411");
    expect(read).not.toHaveBeenCalled();
    expect(head().textContent).not.toContain("all cards");
  });
});

describe("MatchList: a long set", () => {
  const MANY = Array.from({ length: 1176 }, (_, i) =>
    tx({ id: `m${i}`, is_fraud: 0, merchant_name: `Shop ${i}`, timestamp: new Date(Date.parse("2026-05-01T00:00:00Z") + i * 60_000).toISOString() }),
  );
  const timeOf = (i: number) => MANY[i].timestamp;
  const names = () => rows().map((r) => Number(/Shop (\d+)/.exec(r.textContent ?? "")![1]));
  const scroller = () => list().querySelector<HTMLElement>("[data-match-rows]")!;

  beforeEach(() => {
    load({ transactions: MANY });
    at("2027-01-01T00:00:00Z");
    // No layout in this DOM: each row is 40 px high and the list shows ten.
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
      return rows().indexOf(this) * 40;
    });
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(40);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(400);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.querySelectorAll('[role="button"]').length * 40;
    });
  });

  it("draws 50 rows round the open record, in the middle of the list", () => {
    at(timeOf(600));
    render(<MatchList />);
    open("mcc", "5411");
    expect(rows()).toHaveLength(50);
    expect(names()[0]).toBe(624);
    expect(names()[49]).toBe(575);
    expect(screen.getByRole("button", { name: "Show 50 later" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show 50 earlier" })).toBeInTheDocument();
    expect(scroller().scrollTop).toBe(24 * 40 - 180);
    expect(head().textContent).toContain("1,176 matches");
  });

  it("adds later rows above without moving the ones in sight, and names what is left", () => {
    at(timeOf(1100));
    render(<MatchList />);
    open("mcc", "5411");
    scroller().scrollTop = 10;
    fireEvent.click(screen.getByRole("button", { name: "Show 50 later" }));
    expect(rows()).toHaveLength(100);
    expect(scroller().scrollTop).toBe(10 + 50 * 40);
    fireEvent.click(screen.getByRole("button", { name: "Show 1 later" }));
    expect(names()[0]).toBe(1175);
    expect(screen.queryByRole("button", { name: / later$/ })).toBeNull();
  });

  it("adds earlier rows below, and gives the focus to the first of them when its button goes", () => {
    at(timeOf(60));
    render(<MatchList />);
    open("mcc", "5411");
    const button = screen.getByRole("button", { name: "Show 35 earlier" });
    act(() => button.focus());
    fireEvent.click(button);
    expect(names()[rows().length - 1]).toBe(0);
    expect(document.activeElement).toBe(rows()[50]);
  });

  it("brings the record of a step into sight and shades it", () => {
    at(timeOf(600));
    render(<MatchList />);
    open("mcc", "5411");
    act(() => {
      at(timeOf(580));
      useSelection.getState().selectTransaction(MANY[580]);
    });
    const current = rows().find((r) => r.hasAttribute("aria-current"))!;
    expect(current.textContent).toContain("Shop 580");
    const s = scroller();
    expect(current.offsetTop).toBeGreaterThanOrEqual(s.scrollTop);
    expect(current.offsetTop + 40).toBeLessThanOrEqual(s.scrollTop + 400);
  });

  it("leaves the list where it is for a step that is in sight", () => {
    at(timeOf(600));
    render(<MatchList />);
    open("mcc", "5411");
    const before = scroller().scrollTop;
    act(() => at(timeOf(601)));
    expect(scroller().scrollTop).toBe(before);
  });
});

describe("MatchList: a rule", () => {
  beforeEach(() => load({ logins: [login], accountEvents: [change], transfers: [wire] }));
  const openRule = (id = "d-1") => act(() => useMatches.getState().openRule(id));

  // Fed no decisions, the list could not name the rule.
  it("stands under the rule's name and answer, with its description and nothing of the longer texts", () => {
    render(<MatchList />);
    openRule();
    expect(head().textContent).toMatch(/account takeover/i);
    expect(head().textContent).toMatch(/step-up/i);
    expect(screen.getByText(RULE.rule.sop!.what)).toBeInTheDocument();
  });

  // Fed an empty case, the measured value would have no count and the events would be none.
  it("counts a measured value in the case and lists the events of the whole session, the newest first", () => {
    render(<MatchList />);
    openRule();
    expect(screen.getByRole("button", { name: "Open matches for ip_asn=AS64499 Quiltide (1 matches)" })).toBeInTheDocument();
    const text = rows().map((r) => r.textContent ?? "");
    expect(text).toHaveLength(3);
    expect(text[0]).toContain("Wire");
    expect(text[1]).toContain("Email changed");
    expect(text[2]).toContain("Handset-9f2");
  });

  it("lists the triggering records alone where none has a session", () => {
    load({ transactions: THREE, transfers: [wire] });
    useDecisionData.setState({ all: [{ ...RULE, id: "d-2", triggerEntityIds: ["t-mid", "t-new"] }] });
    render(<MatchList />);
    openRule("d-2");
    expect(rows()).toHaveLength(2);
    expect(list().textContent).toContain("Heskford Lekki");
    expect(list().textContent).toContain("Garrmere Mall");
    expect(list().textContent).not.toContain("Cobstead Grocers");
    expect(list().textContent).not.toMatch(/wire/i);
  });

  it("gives each of its days a heading, the clock's own too, and its rows no second line", () => {
    at("2026-05-25T12:00:00-05:00");
    load({ transactions: THREE });
    useDecisionData.setState({ all: [{ ...RULE, id: "d-2", triggerEntityIds: ["t-old", "t-new"] }] });
    at("2026-05-27T12:00:00-05:00");
    render(<MatchList />);
    openRule("d-2");
    expect([...list().querySelectorAll("[data-day]")].map((d) => d.textContent)).toEqual(["Wednesday, May 27", "Sunday, May 10"]);
    expect(list().querySelector("[data-detail]")).toBeNull();
  });

  it("shades the event the strip counts, whatever else is selected, and is one Tab stop", () => {
    at("2026-05-25T10:20:00-05:00");
    render(<MatchList />);
    openRule();
    expect(rows().map((r) => r.getAttribute("aria-current"))).toEqual([null, "true", null]);
    expect(rows().map((r) => r.tabIndex)).toEqual([-1, 0, -1]);
    fireEvent.contextMenu(rows()[2]);
    expect(useTagMenu.getState().req?.records).toEqual([{ kind: "login", id: "l-1" }]);
  });

  it("opens no second window: the rule's name is no button", () => {
    render(<MatchList />);
    openRule();
    expect(head().querySelectorAll("button")).toHaveLength(1);
  });

  it("is named by the rule, keeps its name over what scrolls, and its cross closes it", () => {
    render(<MatchList />);
    openRule();
    expect(list().getAttribute("aria-label")).toBe("Account takeover");
    expect(head().querySelector("[data-rule-head]")).toBeNull();
    expect(list().querySelector("[data-match-rows] [data-rule-head]")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close Account takeover" }));
    expect(useMatches.getState().active).toBeNull();
  });
});

describe("MatchList: a tag's records", () => {
  const decided = (id: string, day: number, worked: string, state = "FAIL", finding = "FRAUD") =>
    manifestRowToEntity(verdictNode, { id, state, finding, subject: "Host a1", acct: "a1", worked, y: 29.7, x: -95.4, when: `2026-05-${day}T09:00:00-05:00` });
  const lineOf = (r: HTMLElement) => ["place", "state"].map((k) => r.querySelector(`[data-${k}]`)!.textContent);
  beforeEach(() => {
    useSchema.setState({ nodes: [...NODES, verdictNode] });
    load({ transactions: THREE, entities: [decided("d1", 27, "t-mid"), decided("d2", 28, "t-new"), decided("d3", 11, "t-old", "PASS", "PASSED")] });
  });
  const openTag = (...ids: string[]) => act(() => useMatches.getState().openTag(ids));

  it("counts them under one head with what they share, each under its day by what it was made on, in the colour of its answer", () => {
    render(<MatchList />);
    openTag("d1", "d2", "d3");
    expect(list()).toHaveAttribute("aria-label", "3 decisions");
    expect([...head().firstElementChild!.children].map((e) => e.textContent)).toEqual(["3 Decisions", "Host a1"]);
    expect(rows().map(lineOf)).toEqual([["$580.40 at Heskford Lekki", "Fraud"], ["$580.40 at Garrmere Mall", "Fraud"], ["$580.40 at Cobstead Grocers", "Passed"]]);
    expect(rows().map((r) => r.querySelector<HTMLElement>("[data-state]")!.style.color)).toEqual(["var(--alarm-on-panel)", "var(--alarm-on-panel)", "var(--verdict-pass-on-panel)"]);
    expect([...list().querySelectorAll("[data-day]")].map((d) => d.textContent)).toEqual(["Thursday, May 28", "Wednesday, May 27", "Monday, May 11"]);
    expect(list().querySelector("[data-detail]")).toBeNull();
  });

  it("a press on a row shows it in the Inspector and marks it; the clock, the map and the list stay", () => {
    const before = usePlayhead.getState().playhead;
    render(<MatchList />);
    openTag("d1", "d2");
    expect(rows().filter((r) => r.hasAttribute("aria-current"))).toEqual([]);
    fireEvent.click(rows()[1]);
    expect(useSelection.getState().selected).toMatchObject({ kind: "entity", entity: { id: "d1" } });
    expect(rows().map((r) => r.getAttribute("aria-current"))).toEqual([null, "true"]);
    expect(usePlayhead.getState().playhead).toBe(before);
    expect(useNavigation.getState().pulseEntityId).toBeNull();
    expect(useMatches.getState().active).toMatchObject({ mode: "tag" });
  });

  it("the sign at a row's end goes to its place and time", () => {
    render(<MatchList />);
    openTag("d1", "d2");
    fireEvent.click(rows()[1].querySelector('[data-go] button')!);
    expect(useNavigation.getState().pulseEntityId).toBe("d1");
    expect(usePlayhead.getState().playhead).toBe(Date.parse("2026-05-27T09:00:00-05:00"));
  });

  it("closes by its cross, which names the list, and begins afresh for another tag", () => {
    render(<MatchList />);
    openTag("d1", "d2");
    const first = list();
    openTag("d2", "d3");
    expect(list()).not.toBe(first);
    fireEvent.click(screen.getByRole("button", { name: "Close the list" }));
    expect(useMatches.getState().active).toBeNull();
  });

  it("lists the events that wait at one place under the name of the rule that queued them", () => {
    const queues = (id: string) => ({ ...RULE, id: `q-${id}`, rule: { ...RULE.rule, label: "Shared device" }, triggerEntityIds: [id] });
    useDecisionData.setState({ all: [queues("k-1"), queues("k-2")] });
    load({ entities: [own("k-1", 0, "key viewed, key-1"), own("k-2", 5, "key viewed, key-2")] });
    render(<MatchList />);
    openTag("k-1", "k-2");
    expect([...head().firstElementChild!.children].map((e) => e.textContent)).toEqual(["2 Events", "Shared device"]);
    expect(rows().map((r) => lineOf(r)[0])).toEqual(["key viewed, key-2", "key viewed, key-1"]);
  });
});

describe("MatchList: what a row leaves to the head", () => {
  it("does not say the open value again on its second line, in a story's own kind and in a bank's", () => {
    load({ entities: [own("k-1", 0, "$10.00, Lindqvale", "key-A8, AS64498 Cloud region"), own("k-2", 1, "$8.00, Hartvale", "AS64498 Cloud region")] });
    const { unmount } = render(<MatchList />);
    open("ip_asn", "AS64498 Cloud region");
    expect(rows().map((r) => r.querySelector("[data-detail]")?.textContent ?? null)).toEqual([null, "key-A8"]);
    unmount();
    load({ transactions: THREE });
    render(<MatchList />);
    open("acquirer", "Sorrelwick Switch");
    expect(rows()[0].querySelector("[data-detail]")!.textContent).toBe("942STIP");
    open("auth_source", "stip");
    expect(rows()[0].querySelector("[data-detail]")!.textContent).toBe("942Sorrelwick Switch");
  });

  it("names a card as the Inspector does, by its last four digits", () => {
    load({ transactions: [tx({ card_last_four: "4729" })] });
    render(<MatchList />);
    open("card_id", "c1");
    expect(head().textContent).toContain("\u00b7\u00b7\u00b7\u00b74729");
    expect(head().textContent).not.toContain("c1");
  });

  it("says a decision's answer once, as a word, in the colour of the answer", () => {
    const decision: ScenarioNode = {
      kind: "decision", label: "Decision", palette: "#ff6b6b", source: "json", timestamp: "decided_at",
      primary: "${outcome}, ${target_label}", secondary: "${decided_by}, ${status}", pivotable: ["card_id"],
      decision: { status: "status", outcome: "outcome", note: "note", actor: "decided_by", target: "target_label", key: "card_id", event: "event_id" },
    };
    const made = (id: string, status: string, outcome: string, hour: number) =>
      manifestRowToEntity(decision, { id, status, outcome, target_label: "Houston, TX", decided_by: "investigator", card_id: "c9", decided_at: `2026-05-27T0${hour}:00:00-05:00` });
    useSchema.setState({ nodes: [decision] });
    load({ entities: [made("d1", "FAIL", "FRAUD", 7), made("d2", "PASS", "PASSED", 8), made("d3", "WAITING", "WAITING", 9)] });
    render(<MatchList />);
    open("card_id", "c9");
    expect(rows().map((r) => r.querySelector("[data-place]")!.textContent)).toEqual(["Waiting, Houston, TX", "Passed, Houston, TX", "Fraud, Houston, TX"]);
    expect(rows().map((r) => r.querySelector<HTMLElement>("[data-state]")!.style.color)).toEqual(["var(--verdict-wait-on-panel)", "var(--verdict-pass-on-panel)", "var(--alarm-on-panel)"]);
    expect(list().querySelector("[data-detail]")).toBeNull();
  });
});

describe("MatchList: a story's own kind", () => {
  beforeEach(() => load({ entities: [own("k-1", 0, "key viewed, key-1")] }));

  it("says its name, its second line and its kind", () => {
    render(<MatchList />);
    open("ip_asn", "AS64498 Cloud region");
    const text = rows()[0].textContent ?? "";
    for (const part of ["key viewed, key-1", "seat-1, Amsterdam", "Key event"]) expect(text).toContain(part);
  });

  it.each(["quiet", "neon"] as const)("writes its kind in the kind's colour, which follows the theme, and tints the row with it, in %s", (color) => {
    useTheme.setState({ color, theme: "light" });
    const ink = () => storyInk(NODES, useTheme.getState().theme, color).get("key_event")!.mark;
    const painted = () => screen.getByText("Key event").style.color;
    const probe = document.createElement("i");
    const as = (hex: string) => ((probe.style.color = hex), probe.style.color);
    render(<MatchList />);
    open("ip_asn", "AS64498 Cloud region");
    expect(painted()).toBe(as(ink()));
    expect(rows()[0].style.getPropertyValue("--tint")).toBe(ink());
    act(() => useTheme.setState({ theme: "dark" }));
    expect(painted()).toBe(as(ink()));
    expect(rows()[0].style.getPropertyValue("--tint")).toBe(ink());
  });
});

describe("MatchList over records a manifest declares", () => {
  const shipment: ScenarioNode = {
    kind: "shipment", label: "Shipment", palette: "#ffb347", source: "sql", coords: null, timestamp: "issued_at",
    primary: "${id} \u00b7 ${reason}", secondary: "${holder_name}", pivotable: ["tracking"],
  };
  const sent = (id: string, at: string) =>
    manifestRowToEntity(shipment, { id, issued_at: at, tracking: "trk-4729", holder_name: "Griff Hallam", reason: "RETURN" });

  it("draws a row for each from its labels, and a press goes to it", () => {
    useSchema.setState({ nodes: [shipment] });
    load({ entities: [sent("t-a2", "2026-05-17T11:08:00-05:00"), sent("t-a1", "2026-05-12T10:14:00-05:00")] });
    render(<MatchList />);
    open("tracking", "trk-4729");
    expect(screen.getAllByText("Shipment")).toHaveLength(2);
    fireEvent.click(screen.getByText("t-a2 \u00b7 RETURN").closest('[role="button"]')!);
    expect(useNavigation.getState().pulseEntityId).toBe("t-a2");
    expect(useSelection.getState().selected).toMatchObject({ kind: "entity" });
  });
});
