import React from "react";

const VERTEX_SHADER_SRC = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

// Lightweight domain-warped liquid metal beneath a matte obsidian surface.
// Localized electric-red + subtle violet glow strictly follows the cursor and fades cleanly when idle.
const FRAGMENT_SHADER_SRC = `
precision mediump float;

varying vec2 v_uv;

uniform vec2 u_resolution;
uniform float u_time;
uniform vec2 u_cursor;
uniform float u_cursorActive;
uniform float u_isCompact;
uniform vec4 u_ripples[4];

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  // Octave 1
  value += amp * noise(p);
  p = rot * p * 1.92;
  amp *= 0.5;
  // Octave 2
  value += amp * noise(p);
  if (u_isCompact < 0.5) {
    p = rot * p * 2.02;
    amp *= 0.5;
    value += amp * noise(p);
  }
  return value;
}

float rippleHeight(vec2 uv, float aspect) {
  float h = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 r = u_ripples[i];
    if (r.w > 0.002) {
      vec2 d = vec2((uv.x - r.x) * aspect, uv.y - r.y);
      float dist = length(d);
      float wave = sin(dist * 34.0 - r.z * 7.2);
      float env = exp(-dist * 5.8) * exp(-r.z * 1.7) * r.w;
      // Soft ring localization so ripples stay near the cursor
      float front = exp(-pow((dist - r.z * 0.21) * 8.5, 2.0));
      h += wave * (env * 0.65 + front * exp(-r.z * 1.45) * r.w * 0.55);
    }
  }
  return h;
}

float surfaceHeight(vec2 uv, float aspect, float t, out float rip) {
  vec2 p = vec2(uv.x * aspect, uv.y) * 2.15;
  // Very slow organic liquid-metal flow
  vec2 warp = vec2(
    fbm(p * 0.9 + vec2(t * 0.065, -t * 0.042)),
    fbm(p * 0.9 + vec2(-t * 0.052 + 4.1, t * 0.058 + 1.7))
  );
  vec2 distorted = p + (warp - 0.5) * 1.35;

  // Localized cursor refraction displacement
  vec2 cd = vec2((uv.x - u_cursor.x) * aspect, uv.y - u_cursor.y);
  float cdist = length(cd);
  float pull = exp(-cdist * cdist * 11.0) * u_cursorActive;
  distorted += cd * pull * 0.42;

  rip = rippleHeight(uv, aspect);
  float baseWaves = fbm(distorted + vec2(t * 0.032, -t * 0.025));
  return baseWaves + rip * 0.14;
}

void main() {
  vec2 uv = v_uv;
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);
  float t = u_time;

  float ripCenter = 0.0;
  float eps = u_isCompact > 0.5 ? 0.012 : 0.008;
  float h = surfaceHeight(uv, aspect, t, ripCenter);
  float tmp = 0.0;
  float hx = surfaceHeight(uv + vec2(eps, 0.0), aspect, t, tmp);
  float hy = surfaceHeight(uv + vec2(0.0, eps), aspect, t, tmp);

  vec3 normal = normalize(vec3((h - hx) * 4.6, (h - hy) * 4.6, 1.0));
  vec3 viewDir = vec3(0.0, 0.0, 1.0);

  // Matte obsidian & deep charcoal ambient base (extremely restrained movement)
  vec3 obsidian = vec3(0.020, 0.020, 0.027);
  vec3 charcoal = vec3(0.052, 0.053, 0.068);
  vec3 col = mix(obsidian, charcoal, smoothstep(0.18, 0.88, h));

  // Whisper-subtle cool brushed-metal ambient crest sheen beneath matte layer
  vec3 ambientKey = normalize(vec3(0.35, 0.55, 0.75));
  float specAmbient = pow(max(dot(reflect(-ambientKey, normal), viewDir), 0.0), 18.0);
  col += vec3(0.036, 0.039, 0.052) * specAmbient;

  // Localized cursor light only in the immediate area surrounding the pointer
  vec2 cDelta = vec2((uv.x - u_cursor.x) * aspect, uv.y - u_cursor.y);
  float cDist = length(cDelta);
  float radiusScale = u_isCompact > 0.5 ? 0.24 : 0.30;
  float falloff = exp(-(cDist * cDist) / (radiusScale * radiusScale)) * u_cursorActive;
  float tightCore = exp(-(cDist * cDist) / (radiusScale * radiusScale * 0.24)) * u_cursorActive;

  vec3 cursorLightPos = vec3(u_cursor.x * aspect, u_cursor.y, 0.26);
  vec3 surfacePos = vec3(uv.x * aspect, uv.y, 0.0);
  vec3 lightDir = normalize(cursorLightPos - surfacePos);
  vec3 halfVec = normalize(lightDir + viewDir);

  float diffCursor = max(dot(normal, lightDir), 0.0);
  float specCursor = pow(max(dot(normal, halfVec), 0.0), 26.0);
  float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.5);

  vec3 electricRed = vec3(1.0, 0.165, 0.26);
  vec3 violetSheen = vec3(0.545, 0.36, 0.965);

  // Soft electric-red core glow with subtle violet grazing reflection on liquid crests
  vec3 glow =
    electricRed * (falloff * (0.105 + diffCursor * 0.11) + tightCore * 0.105 + specCursor * falloff * 0.32) +
    violetSheen * (falloff * fresnel * 0.24 + specCursor * falloff * 0.14 * smoothstep(0.04, 0.28, cDist));

  // Highlight ripple edges around the cursor cleanly without brightening the full frame
  float rippleEdge = clamp(abs(ripCenter) * 1.15, 0.0, 1.0) * (0.35 + falloff * 1.2) * u_cursorActive;
  glow += mix(electricRed, violetSheen, 0.38) * rippleEdge * 0.075;

  col += glow;

  // Gentle vignette keeps outer edges deeply matte and dark
  vec2 vigUv = (uv - 0.5) * 2.0;
  float vig = 1.0 - dot(vigUv * vec2(0.45, 0.55), vigUv * vec2(0.45, 0.55)) * 0.28;
  col *= clamp(vig, 0.65, 1.0);

  // Micro-dither eliminates 8-bit dark gradient banding
  float dither = (hash21(gl_FragCoord.xy + fract(t)) - 0.5) * (1.0 / 255.0);
  col += dither;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

interface RippleSlot {
  x: number;
  y: number;
  age: number;
  strength: number;
}

/**
 * Full-application WebGL liquid-metal matte backdrop with localized
 * cursor-following electric-red / violet glow and decaying ripples.
 * Automatically falls back to a static matte surface when reduced motion
 * is requested or WebGL is unavailable, pauses when hidden, and scales down
 * rendering intensity on smaller screens.
 */
export function FoundryLiquidBackdrop() {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const [fallbackActive, setFallbackActive] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === "undefined") return;

    const prefersReducedMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (prefersReducedMotion) {
      setFallbackActive(true);
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    let gl: WebGLRenderingContext | null = null;
    try {
      gl =
        canvas.getContext("webgl", {
          alpha: false,
          antialias: false,
          depth: false,
          stencil: false,
          preserveDrawingBuffer: false,
          powerPreference: "low-power",
        }) ||
        (canvas.getContext(
          "experimental-webgl",
        ) as WebGLRenderingContext | null);
    } catch {
      gl = null;
    }

    if (!gl) {
      setFallbackActive(true);
      return;
    }

    const vert = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const frag = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vert || !frag) {
      if (vert) gl.deleteShader(vert);
      if (frag) gl.deleteShader(frag);
      setFallbackActive(true);
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vert);
      gl.deleteShader(frag);
      setFallbackActive(true);
      return;
    }
    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      gl.deleteShader(vert);
      gl.deleteShader(frag);
      setFallbackActive(true);
      return;
    }

    const quadBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const posLoc = gl.getAttribLocation(program, "a_position");
    const uResolution = gl.getUniformLocation(program, "u_resolution");
    const uTime = gl.getUniformLocation(program, "u_time");
    const uCursor = gl.getUniformLocation(program, "u_cursor");
    const uCursorActive = gl.getUniformLocation(program, "u_cursorActive");
    const uIsCompact = gl.getUniformLocation(program, "u_isCompact");
    const uRipples = gl.getUniformLocation(program, "u_ripples[0]");

    gl.useProgram(program);
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    let isCompact = window.innerWidth < 768;
    const resize = () => {
      if (!canvas || !gl) return;
      isCompact = window.innerWidth < 768;
      // Lower pixel density on smaller screens and cap desktop DPR for minimal GPU overhead
      const rawDpr = window.devicePixelRatio || 1;
      const scale = isCompact ? 0.65 : Math.min(rawDpr, 1.35) * 0.8;
      const w = Math.max(1, Math.floor(window.innerWidth * scale));
      const h = Math.max(1, Math.floor(window.innerHeight * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
    };
    resize();

    let targetX = 0.5;
    let targetY = 0.5;
    let smoothX = 0.5;
    let smoothY = 0.5;
    let lastSpawnX = 0.5;
    let lastSpawnY = 0.5;
    let lastMoveAt = -999;
    let cursorActive = 0;
    let pointerInside = false;
    let nextRippleIdx = 0;
    const ripples: RippleSlot[] = [
      { x: 0.5, y: 0.5, age: 10, strength: 0 },
      { x: 0.5, y: 0.5, age: 10, strength: 0 },
      { x: 0.5, y: 0.5, age: 10, strength: 0 },
      { x: 0.5, y: 0.5, age: 10, strength: 0 },
    ];
    const rippleVec = new Float32Array(16);

    const spawnRipple = (x: number, y: number, strength: number) => {
      ripples[nextRippleIdx] = { x, y, age: 0, strength };
      nextRippleIdx = (nextRippleIdx + 1) % ripples.length;
    };

    const onPointerMove = (e: PointerEvent) => {
      const nx = e.clientX / Math.max(window.innerWidth, 1);
      const ny = 1 - e.clientY / Math.max(window.innerHeight, 1);
      targetX = nx;
      targetY = ny;
      pointerInside = true;
      lastMoveAt = performance.now();
      const moved = Math.hypot(nx - lastSpawnX, ny - lastSpawnY);
      if (moved > (isCompact ? 0.085 : 0.055)) {
        spawnRipple(nx, ny, Math.min(0.85, moved * 3.8));
        lastSpawnX = nx;
        lastSpawnY = ny;
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      const nx = e.clientX / Math.max(window.innerWidth, 1);
      const ny = 1 - e.clientY / Math.max(window.innerHeight, 1);
      targetX = nx;
      targetY = ny;
      pointerInside = true;
      lastMoveAt = performance.now();
      spawnRipple(nx, ny, 1.0);
      lastSpawnX = nx;
      lastSpawnY = ny;
    };

    const onPointerLeave = () => {
      pointerInside = false;
    };

    let rafId = 0;
    let lastTs = performance.now();
    let elapsed = 0;
    let contextLost = false;

    const renderFrame = (ts: number) => {
      if (contextLost || !gl) return;
      if (document.hidden) {
        rafId = 0;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      elapsed += dt;

      // Smooth spring lerp cursor position
      const followRate = 1 - Math.exp(-dt * 8.5);
      smoothX += (targetX - smoothX) * followRate;
      smoothY += (targetY - smoothY) * followRate;

      // Glow fades naturally when idle (>1.5s) or after pointer leaves window
      const idleMs = ts - lastMoveAt;
      const desiredActive = pointerInside && idleMs < 1800 ? 1.0 : 0.0;
      const fadeRate = desiredActive > cursorActive ? dt * 5.2 : dt * 1.35;
      cursorActive += (desiredActive - cursorActive) * Math.min(1, fadeRate);

      for (let i = 0; i < ripples.length; i += 1) {
        const r = ripples[i];
        r.age += dt;
        if (r.age > 3.2) r.strength = 0;
        rippleVec[i * 4 + 0] = r.x;
        rippleVec[i * 4 + 1] = r.y;
        rippleVec[i * 4 + 2] = r.age;
        rippleVec[i * 4 + 3] = r.strength;
      }

      gl.uniform2f(uResolution, canvas.width, canvas.height);
      gl.uniform1f(uTime, elapsed);
      gl.uniform2f(uCursor, smoothX, smoothY);
      gl.uniform1f(uCursorActive, cursorActive);
      gl.uniform1f(uIsCompact, isCompact ? 1.0 : 0.0);
      gl.uniform4fv(uRipples, rippleVec);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      rafId = window.requestAnimationFrame(renderFrame);
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId && !contextLost) {
        lastTs = performance.now();
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      setFallbackActive(true);
    };

    window.addEventListener("resize", resize, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    document.addEventListener("pointerleave", onPointerLeave, {
      passive: true,
    });
    document.addEventListener("visibilitychange", onVisibilityChange);
    canvas.addEventListener("webglcontextlost", onContextLost);

    if (!document.hidden) {
      rafId = window.requestAnimationFrame(renderFrame);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      if (gl) {
        gl.deleteBuffer(quadBuffer);
        gl.deleteProgram(program);
        gl.deleteShader(vert);
        gl.deleteShader(frag);
      }
    };
  }, []);

  if (fallbackActive) {
    return (
      <div
        aria-hidden="true"
        data-testid="foundry-liquid-backdrop"
        data-mode="static-fallback"
        className="foundry-liquid-fallback pointer-events-none fixed inset-0 z-0"
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="foundry-liquid-backdrop"
      data-mode="webgl"
      className="foundry-liquid-canvas pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
}
