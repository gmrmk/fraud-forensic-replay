import { describe, it, expect } from "vitest";
import globeSource from "./GlobeMap.tsx?raw";

// GlobeMap needs a WebGL map and is mounted by no test, so its wiring to the pulse hooks and the
// shared tween is read from source (the pattern of App.root-clip.test.ts). The hooks themselves
// are tested in isolation.
describe("GlobeMap wires the radar pulse", () => {
  // closes G11.
  it("imports and calls useRadarPulse with the map, the loaded flag and the stops", () => {
    expect(globeSource).toMatch(/import\s*\{\s*useRadarPulse\s*\}\s*from\s*["']\.\/useRadarPulse["']/);
    const call = /useRadarPulse\(\{([^}]*)\}\)/.exec(globeSource);
    expect(call, "a useRadarPulse({ ... }) call").not.toBeNull();
    const args = call![1].split(",").map((a) => a.trim()).filter(Boolean).sort();
    expect(args).toEqual(["mapLoadedRef", "mapRef", "stopsRef"]);
  });

  it("gives it the visible stops of the lines that are on", () => {
    expect(globeSource).toMatch(/landingStops\(paths, dataPaths, \{ transactions, logins, genericEntities \}\)/);
    expect(globeSource).toMatch(/stopsRef\.current = stops;/);
  });

  it("no longer drives the map motion through animejs", () => {
    expect(globeSource).not.toMatch(/from\s*["']animejs/);
    expect(globeSource).not.toMatch(/\banime\s*\(/);
  });
});
