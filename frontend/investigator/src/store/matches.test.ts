import { describe, it, expect, beforeEach, vi } from "vitest";
import { useMatches } from "./matches";
import { useLeftList } from "./left-list";
import { usePlayhead } from "./playhead";
import { useTerminalRows } from "../components/match/terminal-rows";

/** Narrow the union for assertions - field-mode tests read field and value. */
function fieldActive() {
  const a = useMatches.getState().active;
  return a?.mode === "field" ? a : null;
}

describe("useMatches store", () => {
  beforeEach(() => {
    useMatches.setState({ active: null });
  });

  it("starts with active = null", () => {
    expect(useMatches.getState().active).toBeNull();
  });

  it("open() sets field mode with active.field + active.value", () => {
    useMatches.getState().open("acquirer", "Zamberi Pay");
    const a = fieldActive();
    expect(a?.field).toBe("acquirer");
    expect(a?.value).toBe("Zamberi Pay");
  });

  it("open() REPLACES the active match (no list)", () => {
    useMatches.getState().open("mcc", "5411");
    useMatches.getState().open("acquirer", "Harlowe Bank");
    const a = fieldActive();
    expect(a?.field).toBe("acquirer");
    expect(a?.value).toBe("Harlowe Bank");
  });

  it("close() clears active", () => {
    useMatches.getState().open("mcc", "5411");
    useMatches.getState().close();
    expect(useMatches.getState().active).toBeNull();
  });

  it("openRule() sets rule mode with the decision id", () => {
    useMatches.getState().openRule("decision:account-takeover:gen-login-40927");
    const a = useMatches.getState().active;
    expect(a?.mode).toBe("rule");
    expect(a?.mode === "rule" && a.decisionId).toBe(
      "decision:account-takeover:gen-login-40927",
    );
  });

  it("open() after openRule() replaces rule mode with field mode", () => {
    useMatches.getState().openRule("decision:x");
    useMatches.getState().open("mcc", "5411");
    expect(useMatches.getState().active?.mode).toBe("field");
  });
});

describe("toggle: the same press closes", () => {
  beforeEach(() => {
    useMatches.setState({ active: null });
  });

  it("opens, moves to another value, and closes on the open one", () => {
    useMatches.getState().toggle("mcc", "5411");
    expect(fieldActive()?.value).toBe("5411");
    useMatches.getState().toggle("mcc", "5814");
    expect(fieldActive()?.value).toBe("5814");
    useMatches.getState().toggle("merchant_name", "5814");
    expect(fieldActive()?.field).toBe("merchant_name");
    useMatches.getState().toggle("merchant_name", "5814");
    expect(useMatches.getState().active).toBeNull();
  });

  it("holds one kind of a value apart from another and from all of them", () => {
    const { toggle } = useMatches.getState();
    toggle("org_id", "org-1", "signin");
    expect(fieldActive()?.kind).toBe("signin");
    toggle("org_id", "org-1", "usage");
    expect(fieldActive()?.kind).toBe("usage");
    toggle("org_id", "org-1");
    expect(fieldActive()).toMatchObject({ field: "org_id", value: "org-1" });
    expect(fieldActive()?.kind).toBeUndefined();
    toggle("org_id", "org-1", "usage");
    toggle("org_id", "org-1", "usage");
    expect(useMatches.getState().active).toBeNull();
  });

  it("keeps where the clock stood at each opening", () => {
    usePlayhead.setState({ playhead: 100 });
    useMatches.getState().open("mcc", "5411");
    expect(useMatches.getState().openedAt).toBe(100);
    usePlayhead.setState({ playhead: 200 });
    expect(useMatches.getState().openedAt).toBe(100);
    useMatches.getState().openRule("decision:a");
    expect(useMatches.getState().openedAt).toBe(200);
  });

  it("toggleRule opens a rule, moves to another, and closes on the open one", () => {
    const rule = () => {
      const a = useMatches.getState().active;
      return a?.mode === "rule" ? a.decisionId : null;
    };
    useMatches.getState().toggleRule("decision:a");
    expect(rule()).toBe("decision:a");
    useMatches.getState().toggleRule("decision:b");
    expect(rule()).toBe("decision:b");
    useMatches.getState().toggleRule("decision:b");
    expect(useMatches.getState().active).toBeNull();
  });
});

describe("a tag's records", () => {
  const ids = () => {
    const a = useMatches.getState().active;
    return a?.mode === "tag" ? a.ids : null;
  };
  beforeEach(() => useMatches.setState({ active: null }));

  it("toggleTag opens a tag's records, moves to another tag's, and closes on the same ones", () => {
    useMatches.getState().toggleTag(["d1", "d2"]);
    expect(ids()).toEqual(["d1", "d2"]);
    useMatches.getState().toggleTag(["d1", "d3"]);
    expect(ids()).toEqual(["d1", "d3"]);
    useMatches.getState().toggleTag(["d1", "d3"]);
    expect(useMatches.getState().active).toBeNull();
  });

  it("take the place of an open value, and a value takes theirs", () => {
    useMatches.getState().open("mcc", "5411");
    useMatches.getState().openTag(["d1"]);
    expect(ids()).toEqual(["d1"]);
    useMatches.getState().open("mcc", "5411");
    expect(ids()).toBeNull();
  });
});

describe("opening unfolds the left list", () => {
  beforeEach(() => {
    useMatches.setState({ active: null });
    useLeftList.setState({ side: "yours", folded: true });
  });

  it("unfolds for a match and leaves the side", () => {
    useMatches.getState().open("mcc", "5411");
    expect(useLeftList.getState()).toMatchObject({ side: "yours", folded: false });
  });

  it("unfolds for a rule", () => {
    useMatches.getState().openRule("decision:x");
    expect(useLeftList.getState().folded).toBe(false);
  });

  it("unfolds for a tag", () => {
    useMatches.getState().openTag(["d1"]);
    expect(useLeftList.getState().folded).toBe(false);
  });

  it("does not unfold on close", () => {
    useLeftList.setState({ folded: false });
    useMatches.getState().open("mcc", "5411");
    useLeftList.setState({ folded: true });
    useMatches.getState().close();
    expect(useLeftList.getState().folded).toBe(true);
  });
});

describe("a terminal's rows of all cards", () => {
  const load = vi.fn();
  beforeEach(() => {
    useMatches.setState({ active: null });
    load.mockReset();
    useTerminalRows.setState({ load });
  });

  it("are asked for however the match is opened", () => {
    useMatches.getState().open("terminal_id", "T-9");
    expect(load).toHaveBeenLastCalledWith("T-9");
    useMatches.getState().close();
    useMatches.getState().toggle("terminal_id", "T-8");
    expect(load).toHaveBeenLastCalledWith("T-8");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("are not asked for by another field or a rule", () => {
    useMatches.getState().open("mcc", "5411");
    useMatches.getState().openRule("decision:x");
    expect(load).not.toHaveBeenCalled();
  });
});
