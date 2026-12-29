// The expected marks of a story's own kinds, one table for each of three stories, two themes and seven colour
// modes, in manifest order. Written from the designer's engine run, never from theme/kind-ink.ts: the test
// compares the port against these rows. A pinned table: a new manifest colour or a change of the rule is a new
// run of the engine, not an edit here. Two modes are the exception, rainbow and the default (quiet): their rows
// are the resolver's own output, which holds what is there and proves nothing about the port.
import type { ColorMode, Theme } from "./axes";

type Marks = Record<Theme, Record<ColorMode, Record<string, string>>>;

export const EXPECTED: Record<"platform-access" | "key-many-networks" | "card-fraud", Marks> = {
  "platform-access": {
    dark: {
      rainbow: { org: "#6e8bb0", console_signin: "#d4b987", key_event: "#aca585", usage: "#d98a4e", decision: "#ff6b35" },
      neon: { org: "#4da3ff", console_signin: "#7ee787", key_event: "#c4a1ff", usage: "#f5a623", decision: "#ff6b6b" },
      deuteranopia: { org: "#61a3ff", console_signin: "#e8d978", key_event: "#6b8bb3", usage: "#d6bd24", decision: "#ff6b35" },
      protanopia: { org: "#61a3ff", console_signin: "#e8d978", key_event: "#6b8bb3", usage: "#d6bd24", decision: "#ff6b35" },
      tritanopia: { org: "#559dc8", console_signin: "#aadefd", key_event: "#9b9dca", usage: "#b9bbda", decision: "#ff6b35" },
      monochrome: { org: "#737373", console_signin: "#d4d4d4", key_event: "#8f8f8f", usage: "#b0b0b0", decision: "#ffffff" },
      quiet: { org: "#4da3ff", console_signin: "#7ee787", key_event: "#c4a1ff", usage: "#f5a623", decision: "#ff6b6b" },
    },
    light: {
      rainbow: { org: "#4e6e96", console_signin: "#47381a", key_event: "#7a7756", usage: "#a8662b", decision: "#c9221a" },
      neon: { org: "#0072eb", console_signin: "#198522", key_event: "#8e4aff", usage: "#a16707", decision: "#ea0000" },
      deuteranopia: { org: "#0048ad", console_signin: "#29250a", key_event: "#55627c", usage: "#413b10", decision: "#c9221a" },
      protanopia: { org: "#0048ad", console_signin: "#29250a", key_event: "#55627c", usage: "#413b10", decision: "#c9221a" },
      tritanopia: { org: "#437aaf", console_signin: "#022940", key_event: "#59437f", usage: "#42315d", decision: "#c9221a" },
      monochrome: { org: "#2a2a2a", console_signin: "#757575", key_event: "#434343", usage: "#5c5c5c", decision: "#000000" },
      quiet: { org: "#0072eb", console_signin: "#198522", key_event: "#8e4aff", usage: "#a16707", decision: "#ea0000" },
    },
  },
  "key-many-networks": {
    dark: {
      rainbow: { org: "#6e8bb0", principal: "#acbdd2", network_seen: "#e5d5b8", reset: "#d98a4e", usage_day: "#a8833d", signin: "#ecaca2", key_event: "#d7673d", request_sample: "#aca585", decision: "#ff6b35" },
      neon: { org: "#4da3ff", principal: "#c4a1ff", network_seen: "#7ee787", reset: "#f5a623", usage_day: "#ffd166", signin: "#ff9bd2", key_event: "#a5d6ff", request_sample: "#56d4dd", decision: "#ff6b6b" },
      deuteranopia: { org: "#61a3ff", principal: "#6b8bb3", network_seen: "#e8d978", reset: "#d6bd24", usage_day: "#a1a1a1", signin: "#0068fa", key_event: "#918963", request_sample: "#abbdd4", decision: "#ff6b35" },
      protanopia: { org: "#61a3ff", principal: "#6b8bb3", network_seen: "#e8d978", reset: "#d6bd24", usage_day: "#a1a1a1", signin: "#0068fa", key_event: "#918963", request_sample: "#abbdd4", decision: "#ff6b35" },
      tritanopia: { org: "#559dc8", principal: "#9b9dca", network_seen: "#aadefd", reset: "#8083bc", usage_day: "#b9bbda", signin: "#d0d1e6", key_event: "#0477bc", request_sample: "#8cc2df", decision: "#ff6b35" },
      monochrome: { org: "#737373", principal: "#818181", network_seen: "#d4d4d4", reset: "#8f8f8f", usage_day: "#e9e9e9", signin: "#9f9f9f", key_event: "#c1c1c1", request_sample: "#b0b0b0", decision: "#ffffff" },
      quiet: { org: "#4da3ff", principal: "#c4a1ff", network_seen: "#7ee787", reset: "#f5a623", usage_day: "#ffd166", signin: "#ff9bd2", key_event: "#a5d6ff", request_sample: "#56d4dd", decision: "#ff6b6b" },
    },
    light: {
      rainbow: { org: "#4e6e96", principal: "#2a3b51", network_seen: "#2d2311", reset: "#a8662b", usage_day: "#775e2c", signin: "#682317", key_event: "#9c4a26", request_sample: "#7a7756", decision: "#c9221a" },
      neon: { org: "#0072eb", principal: "#8e4aff", network_seen: "#198522", reset: "#a16707", usage_day: "#755200", signin: "#e2007d", key_event: "#0061b2", request_sample: "#1c8189", decision: "#ea0000" },
      deuteranopia: { org: "#0048ad", principal: "#55627c", network_seen: "#29250a", reset: "#413b10", usage_day: "#4b4e53", signin: "#00204d", key_event: "#686350", request_sample: "#323948", decision: "#c9221a" },
      protanopia: { org: "#0048ad", principal: "#55627c", network_seen: "#29250a", reset: "#413b10", usage_day: "#4b4e53", signin: "#00204d", key_event: "#686350", request_sample: "#323948", decision: "#c9221a" },
      tritanopia: { org: "#437aaf", principal: "#59437f", network_seen: "#022940", reset: "#6f539d", usage_day: "#42315d", signin: "#8369af", key_event: "#045a8d", request_sample: "#1d3d53", decision: "#c9221a" },
      monochrome: { org: "#1a1a1a", principal: "#2a2a2a", network_seen: "#686868", reset: "#373737", usage_day: "#757575", signin: "#434343", key_event: "#5c5c5c", request_sample: "#4f4f4f", decision: "#000000" },
      quiet: { org: "#0072eb", principal: "#8e4aff", network_seen: "#198522", reset: "#a16707", usage_day: "#755200", signin: "#e2007d", key_event: "#0061b2", request_sample: "#1c8189", decision: "#ea0000" },
    },
  },
  "card-fraud": {
    dark: {
      rainbow: { decision: "#ff6b35" },
      neon: { decision: "#ff6b6b" },
      deuteranopia: { decision: "#ff6b35" },
      protanopia: { decision: "#ff6b35" },
      tritanopia: { decision: "#ff6b35" },
      monochrome: { decision: "#ffffff" },
      quiet: { decision: "#ff6b6b" },
    },
    light: {
      rainbow: { decision: "#c9221a" },
      neon: { decision: "#ea0000" },
      deuteranopia: { decision: "#c9221a" },
      protanopia: { decision: "#c9221a" },
      tritanopia: { decision: "#c9221a" },
      monochrome: { decision: "#000000" },
      quiet: { decision: "#ea0000" },
    },
  },
};
