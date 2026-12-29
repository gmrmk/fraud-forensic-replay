import { afterEach, describe, it, expect, vi } from "vitest";
import { createArcLayer, pathBlend } from "./arc-layer-3d";
import { usePlayhead } from "../store/playhead";
import type { Path } from "../store/paths";

// Additive light vanishes on a light basemap: the fraud path drew as a near-invisible pale line in
// the light theme. Light mode composites normally, keeps a readable walked thread, and drops the
// white tip (white on a light map is invisible); dark mode keeps the neon look unchanged.
describe("pathBlend", () => {
  it("dark keeps the additive neon glow", () => {
    expect(pathBlend("dark")).toEqual({ additive: true, baseAlpha: 0.08, tipMix: 1, widthScale: 1 });
  });
  it("light composites normally so the path stays visible on a light map", () => {
    const b = pathBlend("light");
    expect(b.additive).toBe(false);
    expect(b.baseAlpha).toBeGreaterThanOrEqual(0.3);
    expect(b.tipMix).toBe(0);
    expect(b.widthScale).toBeGreaterThan(1);
  });
});

// MapLibre can draw one more frame between the moment a WebGL context is lost and the moment it
// hears about it. If that frame needs the program rebuilt (the projection variant changes where
// the globe hands over to mercator, at zoom 12), compile() runs on the lost context, where the
// compile status reads false, and the layer throws inside MapLibre's frame.
describe("createArcLayer on a lost WebGL context", () => {
  const arc: Path = {
    id: "data:fraud:",
    kind: "fraud",
    color: [1, 0.24, 0.18],
    points: [
      [-95.55, 29.78],
      [3.397, 6.536],
    ],
    nodes: [
      { ts: 1000, frac: 0 },
      { ts: 2000, frac: 1 },
    ],
    territory: false,
  };
  const args = {
    shaderData: { variantName: "globe", vertexShaderPrelude: "", define: "" },
    defaultProjectionData: {
      mainMatrix: new Float32Array(16),
      tileMercatorCoords: new Float32Array(4),
      clippingPlane: new Float32Array(4),
      projectionTransition: 0,
      fallbackMatrix: new Float32Array(16),
    },
  };

  /** A gl stub that behaves like the real thing on this point: a lost context reports a failed
   *  compile with no log; a live one compiles and links. The calls that matter are counted. */
  function fakeGl(lost: boolean) {
    const calls = {
      createShader: vi.fn(() => ({})),
      useProgram: vi.fn(),
      drawArrays: vi.fn(),
    };
    const gl = {
      isContextLost: () => lost,
      ...calls,
      VERTEX_SHADER: 1,
      FRAGMENT_SHADER: 2,
      COMPILE_STATUS: 3,
      LINK_STATUS: 4,
      TRIANGLE_STRIP: 5,
      drawingBufferWidth: 800,
      drawingBufferHeight: 600,
      shaderSource: vi.fn(),
      compileShader: vi.fn(),
      getShaderParameter: () => !lost,
      getShaderInfoLog: () => null,
      deleteShader: vi.fn(),
      createProgram: () => ({}),
      attachShader: vi.fn(),
      linkProgram: vi.fn(),
      getProgramParameter: () => !lost,
      getProgramInfoLog: () => null,
      deleteProgram: vi.fn(),
      getAttribLocation: () => 0,
      getUniformLocation: () => ({}),
      createVertexArray: () => ({}),
      createBuffer: () => ({}),
      deleteVertexArray: vi.fn(),
      deleteBuffer: vi.fn(),
      bindVertexArray: vi.fn(),
      bindBuffer: vi.fn(),
      bufferData: vi.fn(),
      enableVertexAttribArray: vi.fn(),
      vertexAttribPointer: vi.fn(),
      uniformMatrix4fv: vi.fn(),
      uniform4fv: vi.fn(),
      uniform1f: vi.fn(),
      uniform2f: vi.fn(),
      uniform3f: vi.fn(),
      enable: vi.fn(),
      blendFunc: vi.fn(),
      blendFuncSeparate: vi.fn(),
      depthMask: vi.fn(),
    };
    return { gl, calls };
  }

  const paths = [arc];
  const makeLayer = () =>
    createArcLayer(
      () => paths,
      () => 1,
    );

  it("a frame on a lost context builds no program, draws nothing and does not throw", () => {
    const { gl, calls } = fakeGl(true);
    expect(() => makeLayer().render!(gl as never, args as never)).not.toThrow();
    expect(calls.createShader).not.toHaveBeenCalled();
    expect(calls.useProgram).not.toHaveBeenCalled();
    expect(calls.drawArrays).not.toHaveBeenCalled();
  });

  it("a frame on a live context still builds the program and draws the path", () => {
    const { gl, calls } = fakeGl(false);
    makeLayer().render!(gl as never, args as never);
    expect(calls.createShader).toHaveBeenCalledTimes(2);
    expect(calls.useProgram).toHaveBeenCalledTimes(1);
    expect(calls.drawArrays).toHaveBeenCalledTimes(1);
  });

  // The lines outside the open set. The dark theme adds light to light, so many weak grey lines would add up
  // to a bright one: the grey ones are mixed plainly, and none has a bright end or a fading tail.
  it.each(["dark", "light"])("draws an unlit line in its one grey, plainly mixed and even along its length (%s)", (theme) => {
    document.documentElement.setAttribute("data-theme", theme);
    const { gl } = fakeGl(false);
    const named = Object.assign(gl, {
      getUniformLocation: (_p: unknown, name: string) => name,
      SRC_ALPHA: "src",
      ONE: "one",
      ONE_MINUS_SRC_ALPHA: "rest",
    });
    const layer = createArcLayer(() => paths, () => 1, "#4b4e53");
    layer.render!(named as never, args as never);
    document.documentElement.removeAttribute("data-theme");
    expect(layer.id).toBe("arc-3d-unlit");
    // The second pair keeps the canvas solid under the line: a canvas made thinner there lets the page show
    // through, and on the light page the grey came out nearly white.
    expect(gl.blendFuncSeparate).toHaveBeenCalledWith("src", "rest", "one", "rest");
    expect(gl.blendFunc, "nothing sets the canvas's own share again").not.toHaveBeenCalled();
    const [, r, g, b] = gl.uniform3f.mock.calls[0];
    expect([r, g, b].map((v) => Math.round((v as number) * 255))).toEqual([0x4b, 0x4e, 0x53]);
    const set = Object.fromEntries(gl.uniform1f.mock.calls as [string, number][]);
    expect(set.u_tipMix).toBe(0);
    // The tail's brightness at the start of the whole line, as the shader reckons it: as bright as its end.
    expect(Math.exp(-1 / set.u_trailLen)).toBeGreaterThan(0.99);
  });

  // The point after the last drawn one is not on screen yet, so it must not turn the line's end. The
  // same assignment also serves the one-sided case further down, hence the match on the whole branch
  // and on its place ahead of the central difference.
  it("the vertex source takes the direction from the previous point at the last drawn point", () => {
    const { gl } = fakeGl(false);
    makeLayer().render!(gl as never, args as never);
    expect(gl.shaderSource.mock.calls[0][1]).toMatch(
      /if \(okPrev && a_t >= u_frac - 1e-4 &&[^{]*\{\s*d = \(ndcHere - ndcPrev\) \* u_viewport;[^\n]*\s*\} else if \(okPrev && okNext/,
    );
  });

  it("a layer that sat out a lost frame builds its program on the next live frame", () => {
    const layer = makeLayer();
    const dead = fakeGl(true);
    layer.render!(dead.gl as never, args as never);
    const live = fakeGl(false);
    layer.render!(live.gl as never, args as never);
    expect(dead.calls.createShader).not.toHaveBeenCalled();
    expect(live.calls.createShader).toHaveBeenCalledTimes(2);
    expect(live.calls.drawArrays).toHaveBeenCalledTimes(1);
  });

  // A paused map is left still: the path's frontier moves only with the playhead, and the globe
  // already asks for a repaint at every playhead change, so the layer asks for its own repaint
  // only while the playhead is playing.
  describe("its own repaint request", () => {
    afterEach(() => {
      usePlayhead.setState({ isPlaying: false });
    });

    function drawOneFrame() {
      const triggerRepaint = vi.fn();
      const layer = makeLayer();
      layer.onAdd!({ triggerRepaint } as never, fakeGl(false).gl as never);
      layer.render!(fakeGl(false).gl as never, args as never);
      return triggerRepaint;
    }

    it("makes no triggerRepaint call while paused", () => {
      usePlayhead.setState({ isPlaying: false });
      expect(drawOneFrame()).not.toHaveBeenCalled();
    });

    it("makes one triggerRepaint call a frame while playing", () => {
      usePlayhead.setState({ isPlaying: true });
      expect(drawOneFrame()).toHaveBeenCalledTimes(1);
    });
  });
});
