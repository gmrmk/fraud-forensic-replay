import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { DecisionPill } from "./DecisionPill";
import type { Decision } from "../lib/decisions";
import { COLOR_MODES, THEMES } from "../theme/axes";
import { contrastRatio } from "../theme/legibility";
import { resolvePalette } from "../theme/resolve";
import { hexToRgb01 } from "../theme/to-rgb";

function decision(overrides: Partial<Decision> = {}): Decision {
  return {
    id: "decision:account-takeover:gen-login-40927",
    rule: { id: "account-takeover", label: "account-takeover", kind: "login-anomaly" },
    subjectPathKind: "login",
    triggerEntityIds: ["gen-login-40927"],
    inputs: [],
    thresholds: [],
    verdict: "ACCOUNT TAKEOVER",
    decision: "STEP-UP",
    severity: 0.9,
    ...overrides,
  };
}

const MODEL = {
  rule: { id: "ml-card-anomaly", label: "model anomaly", kind: "ml-anomaly" },
  verdict: "MODEL ANOMALY",
  decision: "REVIEW" as const,
};

describe("DecisionPill", () => {
  it("writes the rule's name, then what the rule asks for, each as a sentence does", () => {
    const { container } = render(<DecisionPill decision={decision()} onClick={() => {}} />);
    expect([...container.querySelectorAll("button > span")].map((s) => s.textContent)).toEqual(["Account takeover", "Step-up"]);
  });

  it("says that a rule is a model's, and how often a rule fired", () => {
    const { rerender } = render(<DecisionPill decision={decision(MODEL)} onClick={() => {}} />);
    expect(screen.getByRole("button", { name: "Model anomaly, ML, Review. Open the rule." }).textContent).toBe("Model anomaly, MLReview");
    rerender(<DecisionPill decision={decision()} onClick={() => {}} times={3} />);
    expect(screen.getByRole("button").textContent).toBe("Account takeover ×3Step-up");
  });

  it("fires onClick and carries an aria-label that starts with its visible text", () => {
    const onClick = vi.fn();
    render(<DecisionPill decision={decision()} onClick={onClick} />);
    fireEvent.click(screen.getByRole("button", { name: "Account takeover, Step-up. Open the rule." }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("is plain text where nothing opens, at the head of its own window", () => {
    const { container } = render(<DecisionPill decision={decision()} />);
    expect(container.querySelector("button, [aria-label], .group, .cursor-pointer")).toBeNull();
    expect(container.textContent).toBe("Account takeoverStep-up");
  });

  it("is one button, with no warning glyph and no pill radius", () => {
    const { container } = render(<DecisionPill decision={decision()} onClick={() => {}} />);
    expect(container.querySelectorAll("button")).toHaveLength(1);
    expect(container.textContent).not.toContain("⚠");
    expect(screen.getByRole("button").style.borderRadius).toBe("");
    expect(container.querySelector(".rounded-pill, .rounded-full")).toBeNull();
  });

  it("draws a decline alone in the alarm's colour", () => {
    const { rerender } = render(<DecisionPill decision={decision({ decision: "DECLINE" })} onClick={() => {}} />);
    expect(screen.getByText("Decline").style.color).toBe("var(--alarm-on-panel)");
    for (const [action, word] of [["ALLOW", "Allow"], ["STEP-UP", "Step-up"], ["REVIEW", "Review"]] as const) {
      rerender(<DecisionPill decision={decision({ decision: action })} onClick={() => {}} />);
      expect(screen.getByText(word).style.color, action).toBe("var(--text-muted)");
    }
  });

  it("dimmed: the rule's name is muted, what it asks for keeps its colour and the button takes no opacity", () => {
    const { rerender } = render(<DecisionPill decision={decision({ decision: "DECLINE" })} onClick={() => {}} />);
    expect(screen.getByText("Account takeover")).toHaveClass("text-text");
    rerender(<DecisionPill decision={decision({ decision: "DECLINE" })} onClick={() => {}} emphasized={false} />);
    const btn = screen.getByRole("button");
    expect(screen.getByText("Account takeover")).toHaveClass("text-muted");
    expect(screen.getByText("Decline").style.color).toBe("var(--alarm-on-panel)");
    expect(btn.style.opacity).toBe("");
    expect(btn.className).not.toMatch(/opacity-/);
  });

  // The list keeps 8 px between two rows (DecisionsSection), so two of them stand 27 px apart, over the
  // 24 px target of WCAG 2.5.8.
  it("is as wide as the list and 19 px high", () => {
    render(<DecisionPill decision={decision()} onClick={() => {}} />);
    expect(screen.getByRole("button")).toHaveClass("w-full", "leading-[19px]");
  });

  // A brightness filter would lighten the on-panel colours below 4.5:1 in the light cells, so hover changes
  // no colour of the words.
  it("underlines the rule's name on hover, in its own colour", () => {
    render(<DecisionPill decision={decision()} onClick={() => {}} />);
    expect(screen.getByRole("button")).toHaveClass("group");
    expect(screen.getByRole("button").className).not.toContain("brightness");
    expect(screen.getByText("Account takeover")).toHaveClass("group-hover:underline", "underline-offset-2");
  });
});

describe("chip and badge contrast (tokens, all themes and colour modes)", () => {
  const triplet = (t: string): [number, number, number] => {
    const [r, g, b] = t.split(/\s+/).map((n) => parseInt(n, 10) / 255);
    return [r, g, b];
  };

  it("each on-panel action colour reaches 4.5:1 on the Inspector surface and the matches window", () => {
    const failures: string[] = [];
    let min = Infinity;
    for (const theme of THEMES) {
      for (const color of COLOR_MODES) {
        const p = resolvePalette(theme, color);
        const surfaces = {
          inspector: triplet(p.material.panelBase),
          matches: hexToRgb01(p.neutral.surface),
        };
        for (const slot of ["alarm", "r3", "r1"] as const) {
          const fg = hexToRgb01(p.onPanel[slot]);
          for (const [where, bg] of Object.entries(surfaces)) {
            const c = contrastRatio(fg, bg);
            min = Math.min(min, c);
            if (c < 4.5) failures.push(`${theme}.${color}.${slot} on ${where} = ${c.toFixed(2)}:1`);
          }
        }
      }
    }
    expect(failures).toEqual([]);
    // The loops ran: 3 slots on 2 surfaces in every cell, so the minimum is not an empty walk's Infinity.
    expect(Number.isFinite(min)).toBe(true);
    // Computed from the built site: at least 5.01 in every cell.
    expect(min).toBeGreaterThanOrEqual(5);
  });
});
