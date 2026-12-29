import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { render, screen, fireEvent } from "@testing-library/react";
import { TickerBar } from "./TickerBar";
import { slotFor } from "../theme/entity-mapping";
import { usePlayhead } from "../store/playhead";
import { useNavigation } from "../store/navigation";
import { useSelection } from "../store/selection";
import { buildTickerStream } from "../lib/ticker-stream";
import { manifestRowToEntity } from "../lib/adapters/manifest-row";
import { usePivotData } from "../store/pivot-data";
import type { ScenarioNode } from "../lib/scenarios";
// TickerBar renders label/palette/primary/secondary from the manifest
// node carried on each TickerItem - no hardcoded per-kind switches. The
// nodes here are the REAL shipped card-fraud manifest nodes (loaded
// raw, not hand-copied fixtures), so this suite pins the integration
// the ticker actually ships with: ${field} template strings, never
// bare field keys.
import cardFraudRaw from "../../../../backend/scenarios/card-fraud.scenario.json?raw";

const cardFraudManifest = JSON.parse(cardFraudRaw) as { id: string; nodes: ScenarioNode[] };

function nodeFor(kind: string): ScenarioNode {
  const node = cardFraudManifest.nodes.find((n) => n.kind === kind);
  if (!node) throw new Error(`card-fraud manifest is missing the ${kind} node`);
  return node;
}

const authNode = nodeFor("auth"); // label "Authorization", palette #00e5ff
const fraudNode = nodeFor("fraud"); // label "Fraud", palette #ff3d2e
const loginNode = nodeFor("login"); // label "Login", palette #ff5ce8

const T_AUTH_1 = "2026-05-26T08:00:00-05:00";
const T_LOGIN = "2026-05-26T10:00:00-05:00";
const T_AUTH_2 = "2026-05-26T12:00:00-05:00";
const MS_AUTH_1 = Date.parse(T_AUTH_1);
const MS_LOGIN = Date.parse(T_LOGIN);
const MS_AUTH_2 = Date.parse(T_AUTH_2);

// Rows carry the fields the navigate() bridge reads (id, timestamp,
// coords) plus the fields the manifest node templates name. Raw rows
// flow through TickerItem.raw exactly as App's fetched arrays would.
const AUTH_ROW_1 = {
  id: "t1",
  timestamp: T_AUTH_1,
  merchant_name: "Daily Grind",
  amount: 4.75,
  mcc: "5812",
  merchant_country: "US",
  merchant_lat: 29.78,
  merchant_lng: -95.39,
};
const AUTH_ROW_2 = {
  id: "t2",
  timestamp: T_AUTH_2,
  merchant_name: "Vinyl Vault",
  amount: 13.59,
  mcc: "5999",
  merchant_country: "US",
  merchant_lat: 29.74,
  merchant_lng: -95.46,
};
const LOGIN_ROW = {
  id: "l1",
  timestamp: T_LOGIN,
  device_fp: "Handset-Browser-A1F8",
  outcome: "success",
  ip_type: "residential",
  ip_lat: 29.76,
  ip_lng: -95.37,
};
const FRAUD_ROW = {
  id: "f1",
  timestamp: T_AUTH_1,
  merchant_name: "Heskford Lekki",
  amount: 890.5,
  mcc: "5411",
  merchant_country: "NG",
  merchant_lat: 6.44,
  merchant_lng: 3.47,
};

// The merged cross-kind stream: auth t1 (08:00) -> login l1 (10:00) ->
// auth t2 (12:00). Built through the real stream layer so these tests
// pin the integration TickerBar actually ships with.
const ITEMS = buildTickerStream(
  { auth: [AUTH_ROW_1, AUTH_ROW_2], login: [LOGIN_ROW] },
  [authNode, loginNode],
);

describe("TickerBar", () => {
  beforeEach(() => {
    usePlayhead.setState({
      playhead: 0,
      minTime: MS_AUTH_1,
      maxTime: MS_AUTH_2,
      isPlaying: false,
    });
    useNavigation.setState({
      panTarget: null,
      zoomTarget: null,
      pulseEntityId: null,
      pulseToken: 0,
    });
    useSelection.setState({ selected: null });
    usePivotData.setState({ entities: [] });
  });

  it("shows nothing when items list is empty", () => {
    const { container } = render(<TickerBar items={[]} />);
    expect(container.querySelector('[data-testid="ticker-event"]')).toBeNull();
  });

  it("merges both kinds time-ordered: the login row sits at 2 of 3 between the two auths", () => {
    usePlayhead.setState({ playhead: MS_LOGIN });
    render(<TickerBar items={ITEMS} />);
    expect(screen.getByText(/Handset-Browser-A1F8/)).toBeInTheDocument();
    expect(screen.getByText(/2 of 3/)).toBeInTheDocument();
  });

  it("login row renders the manifest node label uppercase plus device_fp primary", () => {
    usePlayhead.setState({ playhead: MS_LOGIN });
    render(<TickerBar items={ITEMS} />);
    expect(screen.getByText("Login")).toHaveClass("uppercase");
    expect(screen.getByText(/Handset-Browser-A1F8/)).toBeInTheDocument();
    expect(screen.getByText(/Success/)).toBeInTheDocument();
  });

  it("card row keeps the old ticker's full density: $amount at merchant / mcc, country", () => {
    usePlayhead.setState({ playhead: MS_AUTH_1 });
    render(<TickerBar items={ITEMS} />);
    expect(screen.getByText("Authorization")).toHaveClass("uppercase");
    expect(screen.getByText("$4.75 at Daily Grind")).toBeInTheDocument();
    expect(screen.getByText("5812, US")).toBeInTheDocument();
  });

  it("fraud label routes color through the mode-aware kind token, manifest palette as fallback", () => {
    const fraudItems = buildTickerStream({ fraud: [FRAUD_ROW] }, [fraudNode]);
    usePlayhead.setState({ playhead: MS_AUTH_1 });
    render(<TickerBar items={fraudItems} />);
    const label = screen.getByText("Fraud") as HTMLElement;
    expect(label.className).toContain("ticker-kind-label");
    expect(label).toHaveClass("uppercase");
    expect(screen.getByTestId("ticker-event").style.getPropertyValue("--kind-fallback")).toBe("#ff3d2e");
    expect(label.style.color).toBe("");
  });

  it("fraud row through the real manifest keeps the canonical density: $890.50 at Heskford Lekki / 5411, NG", () => {
    const fraudItems = buildTickerStream({ fraud: [FRAUD_ROW] }, [fraudNode]);
    usePlayhead.setState({ playhead: MS_AUTH_1 });
    render(<TickerBar items={fraudItems} />);
    expect(screen.getByText("$890.50 at Heskford Lekki")).toBeInTheDocument();
    expect(screen.getByText("5411, NG")).toBeInTheDocument();
  });

  it("strikes a declined amount and says declined, and leaves an approved one unmarked", () => {
    for (const code of ["05", "00"]) {
      const items = buildTickerStream({ fraud: [{ ...FRAUD_ROW, auth_response_code: code }] }, [fraudNode]);
      usePlayhead.setState({ playhead: MS_AUTH_1 });
      const { container, unmount } = render(<TickerBar items={items} />);
      expect(container.querySelector("s")?.textContent ?? null).toBe(code === "05" ? "$890.50" : null);
      expect(container).toHaveTextContent(code === "05" ? "$890.50 declined at Heskford Lekki" : "$890.50 at Heskford Lekki");
      unmount();
    }
  });

  it("click event body fires useNavigation.navigate the same way as today for transactions", () => {
    usePlayhead.setState({ playhead: MS_AUTH_1 });
    render(<TickerBar items={ITEMS} />);
    fireEvent.click(screen.getByTestId("ticker-event"));
    const nav = useNavigation.getState();
    expect(nav.pulseEntityId).toBe("t1");
    expect(nav.panTarget).toEqual({ lat: 29.78, lng: -95.39 });
  });

  it("click on a login row navigates by kind (new kinds drive the same primitive)", () => {
    usePlayhead.setState({ playhead: MS_LOGIN });
    render(<TickerBar items={ITEMS} />);
    fireEvent.click(screen.getByTestId("ticker-event"));
    const nav = useNavigation.getState();
    expect(nav.pulseEntityId).toBe("l1");
    expect(nav.panTarget).toEqual({ lat: 29.76, lng: -95.37 });
  });

  it("<- button steps to the previous event across kinds and rewinds the playhead", () => {
    usePlayhead.setState({ playhead: MS_LOGIN });
    render(<TickerBar items={ITEMS} />);
    fireEvent.click(screen.getByRole("button", { name: "Previous event" }));
    expect(useNavigation.getState().pulseEntityId).toBe("t1");
    expect(usePlayhead.getState().playhead).toBe(MS_AUTH_1);
  });

  it("-> button steps to the next event across kinds and advances the playhead", () => {
    usePlayhead.setState({ playhead: MS_AUTH_1 });
    render(<TickerBar items={ITEMS} />);
    fireEvent.click(screen.getByRole("button", { name: "Next event" }));
    expect(useNavigation.getState().pulseEntityId).toBe("l1");
    expect(usePlayhead.getState().playhead).toBe(MS_LOGIN);
  });

  it("-> at end is no-op for playhead (stays at last event)", () => {
    usePlayhead.setState({ playhead: MS_AUTH_2 + 1000 });
    render(<TickerBar items={ITEMS} />);
    fireEvent.click(screen.getByRole("button", { name: "Next event" }));
    expect(usePlayhead.getState().playhead).toBe(MS_AUTH_2 + 1000);
  });

  it("NOW label has 'paused' class when isPlaying=false", () => {
    usePlayhead.setState({ playhead: MS_AUTH_1, isPlaying: false });
    const { container } = render(<TickerBar items={ITEMS} />);
    expect(container.querySelector(".ticker.paused")).not.toBeNull();
  });

  it("TML-22: now-label reads PAUSED when isPlaying=false", () => {
    // The amber-state indicator: text flips from NOW -> PAUSED so a paused
    // timeline is clearly distinguished from a live one (the .paused CSS class
    // adds the amber stripe; this pins the text half of the signal).
    usePlayhead.setState({ playhead: MS_AUTH_1, isPlaying: false });
    const { container } = render(<TickerBar items={ITEMS} />);
    const nowLabel = container.querySelector(".now-label");
    expect(nowLabel?.textContent).toBe("PAUSED");
  });

  it("TML-22: now-label reads NOW when isPlaying=true", () => {
    usePlayhead.setState({ playhead: MS_AUTH_1, isPlaying: true });
    const { container } = render(<TickerBar items={ITEMS} />);
    const nowLabel = container.querySelector(".now-label");
    expect(nowLabel?.textContent).toBe("NOW");
  });

  it("TML-22: index.css has a .ticker.paused CSS rule (amber label gate)", () => {
    // The amber-state indicator requires a CSS rule - the .paused class on
    // the ticker shell must have at least one rule in index.css, otherwise
    // the class is applied but completely invisible (TML-22 root cause).
    const cssPath = resolve(dirname(fileURLToPath(import.meta.url)), "../index.css");
    const css = readFileSync(cssPath, "utf8");
    expect(css).toMatch(/\.ticker\.paused/);
  });

  it("ticker rides the unified bottom-stack flex flow (Phase 5 L): no own absolute/bottom offset, height preserved", () => {
    // Phase 5 L (2026-06-18): the bottom stack (attribution + ticker + Timeline) is
    // now ONE `absolute bottom-0 left-3 right-3 flex flex-col` container in App.tsx.
    // The ticker no longer carries its own `absolute bottom-[119px] left-3 right-3`
    // offset (which drifted whenever the Timeline's content height changed and once
    // got lost entirely). It rides the flex flow at h-9, so its pixel position
    // (distFromBottom=119) is reproduced by the container + the children's intrinsic
    // heights, not a magic offset - and is published as --bottom-stack-h for the
    // Inspector/Matches consumers. (Live before/after ticker measurement is the gate.)
    usePlayhead.setState({ playhead: MS_AUTH_1 });
    const { container } = render(<TickerBar items={ITEMS} />);
    const ticker = container.querySelector(".ticker");
    expect(ticker).not.toBeNull();
    expect(ticker?.className).toContain("h-9"); // height (36px) preserved
    expect(ticker?.className).not.toContain("absolute"); // positioning moved to the parent flex container
    expect(ticker?.className).not.toContain("bottom-[119px]"); // the drift-prone magic offset is gone
  });

  it("the shell is the app's panel, not a fill of its own", () => {
    usePlayhead.setState({ playhead: MS_AUTH_1 });
    const { container } = render(<TickerBar items={ITEMS} />);
    const ticker = container.querySelector(".ticker") as HTMLElement;
    expect(ticker.className).toContain("instrument");
    expect(ticker.className).not.toContain("bg-panel-bg");
  });

  it("says what an arrow does in the app's tooltip and never in the browser's", () => {
    usePlayhead.setState({ playhead: MS_LOGIN });
    const { container } = render(<TickerBar items={ITEMS} />);
    expect(screen.getByRole("button", { name: "Next event" }).getAttribute("data-tip")).toBe("Next event");
    expect(container.querySelector("[title]")).toBeNull();
  });

  it("steppers are FocusButton icon controls (ui/ primitive), not bare buttons", () => {
    // prev/next migrate to <FocusButton variant="icon">, which tags
    // the stable fb-icon hook while forwarding title/onClick (the step tests
    // above still pass through it unchanged).
    usePlayhead.setState({ playhead: MS_LOGIN });
    render(<TickerBar items={ITEMS} />);
    expect(screen.getByRole("button", { name: "Previous event" }).className).toContain("fb-icon");
    expect(screen.getByRole("button", { name: "Next event" }).className).toContain("fb-icon");
  });

  it("prints a stored code as words, and names what happened to the account as the Inspector does", () => {
    const priya: ScenarioNode = { kind: "account_event", label: "Account event", palette: "#ffb347", source: "sql", coords: null, timestamp: "timestamp", primary: "${kind}", secondary: "${field}" };
    const line = () => screen.getByTestId("ticker-event").textContent ?? "";
    const at = (items: ReturnType<typeof buildTickerStream>) => {
      usePlayhead.setState({ playhead: MS_AUTH_2 });
      const view = render(<TickerBar items={items} />);
      const text = line();
      view.unmount();
      return text;
    };
    const login = at(buildTickerStream({ login: [{ ...LOGIN_ROW, outcome: "challenge_passed" }] }, [loginNode]));
    expect(login).toContain("Challenge passed");
    expect(login).toContain("Residential");
    expect(login).toContain("Handset-Browser-A1F8");
    const payee = at(buildTickerStream({ account_event: [{ id: "a1", timestamp: T_LOGIN, kind: "payee_add", field: null, session_id: "s" }] }, [priya]));
    expect(payee).toContain("Payee added");
    const email = at(buildTickerStream({ account_event: [{ id: "a2", timestamp: T_LOGIN, kind: "profile_change", field: "email", old_value: "a@x.test", new_value: "b@x.test", session_id: "s" }] }, [priya]));
    expect(email).toContain("Email changed");
    // The field's own word is in "Email changed" already, so it is not printed a second time.
    expect(email.match(/email/gi)).toHaveLength(1);
    expect(login + payee + email).not.toContain("_");
  });

  it("marks the event with its kind and does not ask for a pulse (fraud)", () => {
    const fraudItems = buildTickerStream({ fraud: [FRAUD_ROW] }, [fraudNode]);
    usePlayhead.setState({ playhead: MS_AUTH_1 });
    render(<TickerBar items={fraudItems} />);
    const event = screen.getByTestId("ticker-event");
    // The kind class is templated from item.kind (data-driven).
    expect(event.className).not.toContain("pulse");
    expect(event.className).toContain("kind-fraud");
  });

  it("marks the event with its kind and does not ask for a pulse (auth)", () => {
    usePlayhead.setState({ playhead: MS_AUTH_1 });
    render(<TickerBar items={ITEMS} />);
    const event = screen.getByTestId("ticker-event");
    expect(event.className).not.toContain("pulse");
    expect(event.className).toContain("kind-auth");
  });

  it("a press on a record of a story's own kind navigates to that loaded record", () => {
    const signinNode: ScenarioNode = {
      kind: "signin",
      label: "Login",
      palette: "#66ccff",
      source: "json",
      timestamp: "timestamp",
      primary: "${outcome}",
      secondary: "${city}",
      coords: { lat: "lat", lng: "lng" },
    };
    const row = { id: "s1", timestamp: T_LOGIN, outcome: "success", city: "Lagos", lat: 6.5, lng: 3.4 };
    const entity = manifestRowToEntity(signinNode, row);
    usePivotData.setState({ entities: [entity] });
    usePlayhead.setState({ playhead: MS_LOGIN });
    render(<TickerBar items={buildTickerStream({ signin: [entity.fields] }, [signinNode])} />);
    fireEvent.click(screen.getByTestId("ticker-event"));
    const nav = useNavigation.getState();
    expect(nav.pulseEntityId).toBe("s1");
    expect(nav.panTarget).toEqual({ lat: 6.5, lng: 3.4 });
  });

  it("the step arrows reach a record of a story's own kind as they reach the card kinds", () => {
    const signinNode: ScenarioNode = {
      kind: "signin",
      label: "Login",
      palette: "#66ccff",
      source: "json",
      timestamp: "timestamp",
      primary: "${outcome}",
      secondary: "${city}",
    };
    const s1 = manifestRowToEntity(signinNode, { id: "s1", timestamp: T_LOGIN, outcome: "success", city: "Lagos" });
    usePivotData.setState({ entities: [s1] });
    const items = buildTickerStream({ auth: [AUTH_ROW_1, AUTH_ROW_2], signin: [s1.fields] }, [authNode, signinNode]);
    usePlayhead.setState({ playhead: MS_AUTH_1 });
    const { unmount } = render(<TickerBar items={items} />);
    fireEvent.click(screen.getByRole("button", { name: "Next event" }));
    expect(useNavigation.getState().pulseEntityId).toBe("s1");
    expect(usePlayhead.getState().playhead).toBe(MS_LOGIN);
    unmount();
    usePlayhead.setState({ playhead: MS_AUTH_2 });
    render(<TickerBar items={items} />);
    fireEvent.click(screen.getByRole("button", { name: "Previous event" }));
    expect(useNavigation.getState().pulseEntityId).toBe("s1");
    expect(usePlayhead.getState().playhead).toBe(MS_LOGIN);
  });

  it("renders a non-FFR schema node (platform-readiness) and click is a safe no-op", () => {
    // Synthetic future schema: ecom_return is NOT in the FFR seed. The
    // row must render from node metadata alone via the same ${field}
    // template contract the shipped manifests use; no entity of its kind
    // is loaded in the pivot-data store, so click must not throw or fire.
    const returnNode: ScenarioNode = {
      kind: "ecom_return",
      label: "Return",
      palette: "#9b8cff",
      source: "sql",
      timestamp: "timestamp",
      primary: "${order_ref}",
      secondary: "$${refund_value}",
    };
    const futureItems = buildTickerStream(
      {
        ecom_return: [
          { id: "r1", timestamp: T_AUTH_2, order_ref: "Item-X", refund_value: 50 },
        ],
      },
      [returnNode],
    );
    usePlayhead.setState({ playhead: MS_AUTH_2 });
    render(<TickerBar items={futureItems} />);
    expect(screen.getByText("Return")).toHaveClass("uppercase");
    expect(screen.getByText(/Item-X/)).toBeInTheDocument();
    // Schema-agnostic guarantee: ecom_return has no .kind-X CSS rule,
    // so --kind-token is unset and the label falls back to the declared manifest
    // palette (#9b8cff) - a new kind still renders its color with zero code.
    expect(screen.getByTestId("ticker-event").style.getPropertyValue("--kind-fallback")).toBe("#9b8cff");
    // refund_value matches the stream layer's money field-name pattern:
    // two-decimal padding, with the literal $ supplied by the template.
    expect(screen.getByText("$50.00")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("ticker-event"));
    expect(useNavigation.getState().pulseEntityId).toBeNull();
  });

  it("index.css maps each .kind-X --kind-token to the on-panel var for its slot (Slice 2-H)", () => {
    // The legible color reaches the dot/label through a chain whose middle hop -
    // the kind→slot mapping in index.css - is asserted nowhere else: a wrong-slot
    // edit (.kind-login → --r3-on-panel) or a dropped --kind-token (silent
    // fallback to the mode-blind manifest hex) would leave every other test green
    // while regressing the feature. Pin index.css to KIND_SLOT (entity-mapping.ts).
    const cssPath = resolve(dirname(fileURLToPath(import.meta.url)), "../index.css");
    const css = readFileSync(cssPath, "utf8");
    const onPanelVar = (slot: string) => `--${slot === "textFaint" ? "text-faint" : slot}-on-panel`;
    // The six base transactional kinds are the ticker's rows.
    const TICKER_KINDS = ["fraud", "auth", "login", "account_event", "transfer", "place"];
    const mismatches: string[] = [];
    for (const kind of TICKER_KINDS) {
      const want = `--kind-token: var(${onPanelVar(slotFor(kind))})`;
      const block = css.match(new RegExp(`\\.event\\.kind-${kind}\\s*\\{([^}]*)\\}`));
      if (!block) mismatches.push(`${kind}: no .kind-${kind} rule in index.css`);
      else if (!block[1].includes(want))
        mismatches.push(`${kind}: expected "${want}", block has: ${block[1].replace(/\s+/g, " ").trim()}`);
    }
    expect(mismatches).toEqual([]);
  });
});
