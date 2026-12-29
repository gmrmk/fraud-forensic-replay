import { describe, expect, it } from "vitest";
import { plainCase, plainLine, plainMarks, sentenceLabel, sentenceValue, codeWords, titleLabel } from "./plain-case";
import { moment } from "./time-words";
import { formatTimeDelta } from "./entities";

describe("the words of Quiet", () => {
  it("writes capitals as a sentence and keeps the abbreviations", () => {
    expect(plainCase("KEY TAKEOVER")).toBe("Key takeover");
    expect(plainCase("ATO")).toBe("ATO");
    expect(plainCase("ATM CASH")).toBe("ATM cash");
    expect(plainCase("Impossible travel")).toBe("Impossible travel");
  });

  it("writes a person's marks inside a sentence as words", () => {
    expect(plainMarks("You marked PASS: 2")).toBe("You marked Pass: 2");
    expect(plainMarks("PASS or FAIL is your own mark.")).toBe("Pass or Fail is your own mark.");
    expect(plainMarks("PASSED at the ATM")).toBe("PASSED at the ATM");
  });

  it("writes a label as a sentence and leaves a name alone", () => {
    expect(sentenceLabel("From Country")).toBe("From country");
    expect(sentenceLabel("POS Entry")).toBe("POS entry");
    expect(sentenceLabel("Prior Sign-in")).toBe("Prior sign-in");
    expect(sentenceLabel("device ID")).toBe("Device ID");
    expect(sentenceLabel("3DS")).toBe("3DS");
  });

  it("a heading has a capital on each word but the small ones inside it", () => {
    expect(titleLabel("At this merchant")).toBe("At This Merchant");
    expect(titleLabel("Key or seat")).toBe("Key or Seat");
    expect(titleLabel("Authorizations within 0.25 miles")).toBe("Authorizations within 0.25 Miles");
    expect(titleLabel("Baseline (30d)")).toBe("Baseline (30d)");
  });

  it("writes a plain code as a sentence and never touches a name or an id", () => {
    expect(sentenceValue("chip fallback swipe")).toBe("Chip fallback swipe");
    expect(sentenceValue("stip")).toBe("STIP");
    expect(sentenceValue("tx-marcus-0031")).toBe("tx-marcus-0031");
    expect(sentenceValue("Handset-Browser-A1F8")).toBe("Handset-Browser-A1F8");
    expect(sentenceValue("US")).toBe("US");
  });

  it("writes the app's own short moment and span in full", () => {
    const ms = Date.UTC(2026, 4, 27, 13, 20);
    expect(sentenceValue(moment(ms))).toBe("Wed, May 27 at 8:20 AM");
    expect(sentenceValue("Tue, May 26 at 10:00 PM CDT")).toBe("Tue, May 26 at 10:00 PM CDT");
    expect(sentenceValue(formatTimeDelta((9 * 60 + 41) * 60_000))).toBe("9 h 41 min");
  });

  it("leaves a sentence that only holds a time alone", () => {
    expect(sentenceValue("Seen at 7:41 AM in Lekki")).toBe("Seen at 7:41 AM in Lekki");
  });
});

describe("a record's line of parts", () => {
  it("writes each part as the app says it, and keeps names, ids and figures", () => {
    expect(plainLine("grant_created, 720 h")).toBe("Grant created, 720 h");
    expect(plainLine("failure, net-102 hosting")).toBe("Failure, net-102 hosting");
    expect(plainLine("aldermoor.example, team, 40 seats")).toBe("aldermoor.example, Team, 40 seats");
    expect(plainLine("run_a1, seat_7")).toBe("run_a1, seat_7");
    expect(plainLine("")).toBe("");
  });
});

describe("a code the data holds with underscores or a plus", () => {
  it.each([
    ["password+otp", "password and one-time code", "Password and one-time code"],
    ["zero_retention", "zero retention", "Zero retention"],
    ["zero_retention_with_exemption", "zero retention with exemption", "Zero retention with exemption"],
    ["retention_conflict", "retention conflict", "Retention conflict"],
    ["grant_created", "grant created", "Grant created"],
    ["challenge_passed", "challenge passed", "Challenge passed"],
    ["challenge_failed", "challenge failed", "Challenge failed"],
    ["risk_score", "risk score", "Risk score"],
    ["velocity_rule", "velocity rule", "Velocity rule"],
    ["chip_fallback_swipe", "chip fallback swipe", "Chip fallback swipe"],
    ["cnp_key", "cnp key", "CNP key"],
    ["cnp_token", "cnp token", "CNP token"],
    ["auto_service", "auto service", "Auto service"],
    ["cash_advance", "cash advance", "Cash advance"],
    ["fast_food", "fast food", "Fast food"],
    ["kids_activity", "kids activity", "Kids activity"],
    ["online_retail", "online retail", "Online retail"],
    ["work_lodging", "work lodging", "Work lodging"],
    ["payee_add", "payee add", "Payee add"],
    ["profile_change", "profile change", "Profile change"],
  ])("writes %s out in words", (code, words, sentence) => {
    expect(codeWords(code)).toBe(words);
    expect(sentenceValue(code)).toBe(sentence);
    expect(sentenceValue(words)).toBe(sentence);
  });

  it.each([
    "gen-payee-alex_t",
    "DesktopOS 14_5",
    "cpe-42.res.example.net",
    "/v1/messages",
    "net-101 corporate",
    "sess-takeover",
    "python-httpx 0.27",
    "key-A26S3T9M",
  ])("leaves the name or id %s as it is", (value) => {
    expect(codeWords(value)).toBe(value);
    expect(sentenceValue(value)).toBe(value);
  });
});
