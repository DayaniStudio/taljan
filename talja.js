"use strict";

const mechanism = Object.freeze({
  radius: 0.15,
  fixedY: 2.97,
  movingY: 1.27,
  ropeZ: 0.52,
  tailStart: 0.66,
  anchorRise: 0.12,
  maximumLift: 1.5,
  bearingParts: 4
});

function ropePath(lift) {
  const { radius: r, fixedY, movingY, ropeZ, tailStart, anchorRise, bearingParts } = mechanism;
  const lower = movingY + lift;
  const endY = fixedY - tailStart - bearingParts * lift;
  const points = [fixedY + anchorRise, lower, fixedY, lower, fixedY, endY];
  const parts = points.slice(1).map((end, index) => ({
    type: "line",
    x: (2 * index - 4) * r,
    from: points[index],
    to: end,
    z: ropeZ,
    bearing: index < bearingParts
  }));
  const wraps = parts.slice(0, -1).map((part, index) => ({
    type: "arc",
    x: part.x + r,
    y: part.to,
    z: ropeZ,
    down: index % 2 === 0
  }));
  return {
    parts,
    wraps,
    endY,
    length: parts.reduce((total, part) => total + Math.abs(part.from - part.to), 0) + wraps.length * Math.PI * r
  };
}

if (typeof module !== "undefined") module.exports = { mechanism, ropePath };


function startPresentation() {
  const canvas = document.querySelector("#model");
  const stage = canvas.closest(".stage");
  const softwareCanvas = document.querySelector("#model-software");
  const diagram = stage.querySelector(".fallback");
  const chapters = [...document.querySelectorAll("[data-scene]")];
  const overlay = document.querySelector("#markers");
  const note = document.querySelector("#model-note");
  const liftValue = document.querySelector("#lift-value");
  const pullValue = document.querySelector("#pull-value");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const focal = 1 / Math.tan(Math.PI / 10);
  let renderer = null;

  const views = [
    { camera: [.62, .20, 7.90, 0, 1.66, .03], caption: "3D-MODELL" },
    { camera: [.37, .13, 7.15, 0, 1.78, .13], caption: "MÅL" },
    { camera: [.66, .21, 8.00, 0, 1.80, .00], caption: "MONTERING" },
    { camera: [.80, .14, 6.10, -1.12, 1.75, .10], caption: "FACKVERK" },
    { camera: [.035, .015, 4.45, .01, 2.10, .45], caption: "REPDRAGNING" },
    { camera: [.06, .015, 13.40, .08, .02, .44], caption: "LYFTET" },
    { camera: [.12, .06, 4.90, .02, 2.10, .43], caption: "KRAFTFÖRDELNING" },
    { camera: [-.64, .19, 7.70, .01, 1.76, .00], caption: "KONSTRUKTIONSVAL" },
    { camera: [-.17, .08, 6.70, .01, 1.72, .15], caption: "REPETS LÄNGD" }
  ];
  let centers = [];
  let stageWidth = 0;
  let stageHeight = 0;
  let bootTime = 0;
  let scheduled = false;
  let lastCount = -1;
  let seen = false;

  function useSoftwareRenderer() {
    try {
      renderer = createRenderer(createCanvasBackend(softwareCanvas, focal));
      renderer.resize(stage.clientWidth, stage.clientHeight);
      stage.dataset.renderer = "canvas";
      canvas.hidden = true;
      softwareCanvas.hidden = false;
    } catch (error) {
      showDiagram(error);
    }
  }

  function showDiagram(error) {
    renderer = null;
    stage.dataset.renderer = "diagram";
    canvas.hidden = true;
    softwareCanvas.hidden = true;
    diagram.hidden = false;
    overlay.replaceChildren();
    note.textContent = "REPDRAGNING";
    console.info("3D-visningen ersattes med ett schema.", error.message);
  }

  function initializeRenderer() {
    try {
      const backend = createWebGLBackend(canvas, focal);
      if (backend) {
        renderer = createRenderer(backend);
        stage.dataset.renderer = "webgl";
        return;
      }
    } catch (error) {
      console.info("3D-modellen ritas med Canvas i stället för WebGL.", error.message);
    }
    useSoftwareRenderer();
  }

  function layout() {
    const mobile = window.matchMedia("(max-width: 760px)").matches;
    centers = chapters.map((chapter, index) => {
      if (index === 0) return 0;
      const copy = chapter.querySelector(".chapter-copy");
      const rect = copy.getBoundingClientRect();
      if (mobile) return window.scrollY + rect.top - stage.offsetHeight - 22;
      return window.scrollY + rect.top + rect.height / 2 - window.innerHeight * .5;
    });
    stageWidth = stage.clientWidth;
    stageHeight = stage.clientHeight;
    overlay.setAttribute("viewBox", `0 0 ${stageWidth} ${stageHeight}`);
    renderer?.resize(stageWidth, stageHeight);
    queue();
  }

  function queue() {
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(frame);
    }
  }

  function frame(time) {
    scheduled = false;
    if (!bootTime) bootTime = time;
    const y = window.scrollY;
    if (!seen && y > 6) seen = true;
    const next = centers.findIndex(center => center > y);
    const current = next < 0 ? views.length - 1 : Math.max(0, next - 1);
    const target = Math.min(views.length - 1, current + 1);
    const travel = target === current ? 0 : clamp((y - centers[current]) / Math.max(1, centers[target] - centers[current]));
    const move = reduce.matches ? Number(travel >= .5) : smooth((travel - .30) / .40);
    const active = move < .5 ? current : target;
    const relative = index => {
      const center = centers[index];
      const incoming = center - (centers[index - 1] ?? center - innerHeight);
      const outgoing = (centers[index + 1] ?? center + innerHeight) - center;
      return clamp(.5 + (y - center) / (y < center ? incoming : outgoing), 0, 1);
    };
    const assemblyTime = relative(2);
    const partsBuilt = smooth((assemblyTime - .09) / .63);
    const assembly = active === 2 ? lerp(1, partsBuilt, smooth((assemblyTime - .12) / .16)) : 1;
    const ropeTime = relative(4);
    const sequence = smooth((ropeTime - .31) / .35) * 9;
    const liftTime = relative(5);
    const liftFraction = reduce.matches ? 1 : smooth((liftTime - .29) / .30);
    const liftMotion = active === 5 ? liftFraction : current === 5 && target === 6 ? 1 - move : 0;
    const slide = renderer ? liftMotion : 1;

    const count = Math.round(slide * 60);
    if (count !== lastCount) {
      liftValue.value = active === 5 ? formatDecimal(slide * 15) : "15";
      pullValue.value = active === 5 ? formatDecimal(slide * 60) : "60";
      lastCount = count;
    }
    chapters[5].style.setProperty("--lift", active === 5 ? slide : 1);
    stage.style.setProperty("--story-progress", clamp(y / centers.at(-1)));
    if (renderer) note.textContent = views[active].caption;

    if (!reduce.matches) {
      for (let index = 1; index < chapters.length; index++) {
        const presence = smooth((relative(index) - .08) / .25);
        chapters[index].style.setProperty("--copy-opacity", String(presence));
        chapters[index].style.setProperty("--copy-y", `${lerp(34, 0, presence)}px`);
      }
    }

    if (!renderer) return;
    if (y > chapters.at(-1).offsetTop + chapters.at(-1).offsetHeight + stageHeight) return;
    const cameraMove = current === 5 && !reduce.matches ? smooth((move - .46) / .54) : move;
    const view = views[current].camera.map((value, index) => lerp(value, views[target].camera[index], cameraMove));
    const intro = reduce.matches || seen ? 1 : smooth((time - bootTime) / 4200);
    view[0] += .22 * (1 - intro) + (active === 0 ? -.14 * travel : 0);
    view[1] += .075 * (1 - intro);
    if (active === 2) view[2] += .35 * Math.sin(Math.PI * partsBuilt);
    const camera = getCamera(view, stageWidth / stageHeight);
    const frameState = {
      assembly,
      structureGlow: active === 3 ? smooth((relative(3) - .20) / .22) : 0,
      route: active === 4 ? sequence : -1,
      lift: slide * mechanism.maximumLift,
      forces: active === 6,
      motion: active === 5
    };
    try {
      renderer.draw(camera, frameState);
    } catch (error) {
      if (stage.dataset.renderer === "webgl") {
        useSoftwareRenderer();
      } else {
        showDiagram(error);
      }
      queue();
      return;
    }
    drawMarkers(overlay, stageWidth, stageHeight, camera, focal, frameState, active, slide);
    if (intro < 1) queue();
  }

  new ResizeObserver(layout).observe(stage);
  window.addEventListener("resize", layout, { passive: true });
  window.addEventListener("scroll", queue, { passive: true });
  reduce.addEventListener("change", queue);
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    if (stage.dataset.renderer === "webgl") {
      useSoftwareRenderer();
      queue();
    }
  });
  initializeRenderer();
  layout();
}

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = value => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};
const formatDecimal = value => String(Math.round(value * 10) / 10).replace(".", ",");
const add = (a, b) => a.map((value, index) => value + b[index]);
const subtract = (a, b) => a.map((value, index) => value - b[index]);
const scale = (point, factor) => point.map(value => value * factor);
const dot = (a, b) => a.reduce((total, value, index) => total + value * b[index], 0);
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]
];
const length = point => Math.hypot(...point);
const unit = point => scale(point, 1 / length(point));

function getCamera(view, aspect) {
  const [azimuth, elevation, originalDistance, x, y, z] = view;
  const distance = originalDistance * Math.max(1, .73 / aspect);
  const target = [x, y, z];
  const eye = add(target, [
    distance * Math.sin(azimuth) * Math.cos(elevation),
    distance * Math.sin(elevation),
    distance * Math.cos(azimuth) * Math.cos(elevation)
  ]);
  const forward = unit(subtract(target, eye));
  const right = unit(cross(forward, [0, 1, 0]));
  const up = unit(cross(right, forward));
  return { eye, forward, right, up, aspect };
}

function drawMarkers(overlay, width, height, camera, focal, state, active, slide) {
  const { radius: r, ropeZ, fixedY, movingY, tailStart, maximumLift } = mechanism;
  const teal = "#216b69";
  const orange = "#9c4a24";
  const charcoal = "#43534a";
  const frontZ = ropeZ + .12;
  const ink = [];
  function project(point) {
    const relative = subtract(point, camera.eye);
    const depth = dot(relative, camera.forward);
    return [
      width * .5 * (1 + dot(relative, camera.right) * focal / depth / camera.aspect),
      height * .5 * (1 - dot(relative, camera.up) * focal / depth)
    ];
  }
  function line(a, b, color, extra = "") {
    ink.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${color}" stroke-width="1.25" ${extra}/>`);
  }
  function text(point, value, color, anchor = "start") {
    ink.push(`<text class="marker-text" x="${point[0]}" y="${point[1]}" text-anchor="${anchor}" fill="${color}">${value}</text>`);
  }
  function circle(point, value, color) {
    ink.push(`<circle cx="${point[0]}" cy="${point[1]}" r="9" fill="#f3f0e7" stroke="${color}"/><text class="marker-badge" x="${point[0]}" y="${point[1] + .1}" fill="${color}">${value}</text>`);
  }
  function callout(point, offset, value, color) {
    const a = project(point);
    const b = [a[0] + offset[0], a[1] + offset[1]];
    const sign = Math.sign(offset[0]);
    const end = [b[0] + 8 * sign, b[1]];
    line(a, b, color, 'opacity=".68"');
    line(b, end, color, 'opacity=".68"');
    ink.push(`<circle cx="${a[0]}" cy="${a[1]}" r="2" fill="${color}"/>`);
    text([end[0] + 4 * sign, end[1] + 4], value, color, sign < 0 ? "end" : "start");
  }
  function dimension(x, initialY, maximumY, fraction, value, color, direction) {
    const a = project([x, initialY, frontZ]);
    const end = project([x, maximumY, frontZ]);
    const b = project([x, lerp(initialY, maximumY, fraction), frontZ]);
    line(a, end, color, 'opacity=".38" stroke-dasharray="3 4"');
    line([a[0] - 4, a[1]], [a[0] + 4, a[1]], color);
    line(a, b, color, 'stroke-linecap="round"');
    line([b[0] - 4, b[1]], [b[0] + 4, b[1]], color);
    if (fraction > .035) {
      const offset = Math.sign(a[1] - b[1]) * 6;
      line(b, [b[0] - 3, b[1] + offset], color);
      line(b, [b[0] + 3, b[1] + offset], color);
    }
    text([b[0] + 10 * direction, (a[1] + end[1]) / 2 + 4], value, color, direction === -1 ? "end" : "start");
  }

  if (active === 3) {
    callout([-1.51, 2.41, -.03], [28, -24], "Triangelstag", teal);
  }
  if (active === 4 || active === 6) {
    const path = ropePath(state.lift);
    for (const [index, wrap] of path.wraps.entries()) {
      if (active === 4 && state.route > index * 2 + .75) {
        const path = [];
        for (let step = 0; step <= 20; step++) {
          const angle = Math.PI * (1 + (wrap.down ? 1 : -1) * step / 20);
          path.push(project([wrap.x + r * Math.cos(angle), wrap.y + r * Math.sin(angle), ropeZ + .025]));
        }
        const color = Math.floor(state.route) === index * 2 + 1 ? "#be592d" : "#805031";
        ink.push(`<polyline points="${path.map(pair => pair.join(",")).join(" ")}" fill="none" stroke="#f4f0e6" stroke-width="5.5" stroke-linecap="round"/>`);
        ink.push(`<polyline points="${path.map(pair => pair.join(",")).join(" ")}" fill="none" stroke="${color}" stroke-width="2.75" stroke-linecap="round"/>`);
        circle(project([wrap.x, wrap.y, frontZ]), String(index + 1), wrap.down ? teal : charcoal);
      }
    }
    if (active === 4) {
      const short = width < 555;
      callout([-4 * r, fixedY + mechanism.anchorRise, frontZ], [short ? -12 : -34, -12], "Fäste", charcoal);
      callout([4 * r, fixedY - .49, frontZ], [short ? 13 : 33, 5], "Dragände", orange);
    } else {
      for (const piece of path.parts.filter(part => part.bearing)) {
        const lower = Math.min(piece.from, piece.to);
        const from = project([piece.x, lower + .28, frontZ]);
        const to = project([piece.x, lower + .59, frontZ]);
        line(from, to, teal);
        line(to, [to[0] - 4, to[1] + 7], teal);
        line(to, [to[0] + 4, to[1] + 7], teal);
      }
      callout([-.16, movingY + state.lift + .62, frontZ], [width < 555 ? -19 : -33, -24], "4 × repspänningen", teal);
      const weightArrow = project([-.15, movingY + state.lift - .66, frontZ]);
      const tip = [weightArrow[0], weightArrow[1] + 36];
      line(weightArrow, tip, orange);
      line(tip, [tip[0] - 4, tip[1] - 7], orange);
      line(tip, [tip[0] + 4, tip[1] - 7], orange);
      text([tip[0] + 10, tip[1]], "Tyngdkraft", orange);
    }
  }
  if (active === 5) {
    dimension(-.74, movingY - .66, movingY - .66 + maximumLift, slide, `${formatDecimal(slide * 15)} cm`, teal, -1);
    const initial = fixedY - tailStart;
    dimension(.95, initial, initial - 4 * maximumLift, slide, `${formatDecimal(slide * 60)} cm`, orange, 1);
  }
  overlay.innerHTML = ink.join("");
}

function createWebGLBackend(canvas, focal) {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: false });
  if (!gl) return null;

  const vertexSource = `
    attribute vec3 aPosition;
    attribute vec3 aNormal;
    uniform mat4 uModel;
    uniform mediump vec3 uEye;
    uniform vec3 uRight, uUp, uForward;
    uniform vec2 uOptics;
    varying mediump vec3 vLocal, vNormal, vWorld;
    void main() {
      vec3 world = (uModel * vec4(aPosition, 1.0)).xyz;
      vec3 offset = world - uEye;
      float depth = dot(offset, uForward);
      gl_Position = vec4(dot(offset, uRight) * uOptics.x, dot(offset, uUp) * uOptics.y, 1.00334 * depth - .200334, depth);
      vWorld = world;
      vLocal = aPosition;
      vNormal = normalize(mat3(uModel) * aNormal);
    }
  `;
  const fragmentSource = `
    precision mediump float;
    uniform mediump vec3 uEye;
    uniform vec3 uColor;
    uniform float uKind, uSeed, uOpacity;
    varying mediump vec3 vLocal, vNormal, vWorld;
    float hash(vec2 p) {
      return fract(sin(dot(mod(p, 127.1), vec2(127.1, 311.7))) * 4375.5453);
    }
    void main() {
      if (uKind == 5.0) {
        vec2 p = vWorld.xz;
        float vignette = 1.0 - smoothstep(.7, 3.65, length(p * vec2(.85, 1.5)));
        float center = exp(-dot(p * vec2(.79, 2.8), p * vec2(.79, 2.8))) * .17;
        vec2 a = (p - vec2(-1.38, 0.)) * vec2(4.0, 2.4);
        vec2 b = (p - vec2(1.38, 0.)) * vec2(4.0, 2.4);
        float feet = (exp(-dot(a,a)) + exp(-dot(b,b))) * .25;
        vec2 grid = abs(fract(p * 4.0 + .5) - .5);
        float lines = 1. - smoothstep(.005, .020, min(grid.x, grid.y));
        gl_FragColor = vec4(.25, .31, .26, uOpacity * (center + feet + lines * .14 * vignette));
        return;
      }

      vec3 normal = normalize(vNormal);
      vec3 eye = normalize(uEye - vWorld);
      vec3 key = normalize(vec3(-.65, .95, .53));
      vec3 fill = normalize(vec3(.71, .31, -.72));
      float diffuse = .66 + max(0., dot(normal, key)) * .39 + max(0., dot(normal, fill)) * .15;
      diffuse *= .95 + .05 * smoothstep(0., .60, vWorld.y);
      float specular = max(0., dot(normal, normalize(vec3(-.48, .82, .47) + eye)));
      vec3 color = uColor;
      if (uKind == 1.0) {
        float grain = vLocal.x * 214.0 + vLocal.z * 172.0 + sin(vLocal.y * 5.0 + uSeed) * .68;
        float streak = sin(grain) * .040 + sin(grain * .39 + uSeed * 3.) * .062;
        float pores = hash(floor(vec2(grain * 2.0, vLocal.y * 85.0))) * .068;
        color *= .98 + streak + pores;
        color += vec3(.16,.117,.075) * pow(specular, 17.);
      } else if (uKind == 2.0) {
        float brush = sin(length(vLocal.xy) * 464.0 + uSeed) * .026;
        float glint = pow(specular, 30.) * .58 + pow(specular, 7.) * .12;
        color = color * (1. + brush) + vec3(.82,.87,.82) * glint;
      } else if (uKind == 3.0) {
        float braid = sin(atan(vLocal.z, vLocal.x) * 3.0 + vLocal.y * 650.0 + uSeed);
        color *= .92 + .16 * smoothstep(-1., 1., braid);
        diffuse += .11;
      } else if (uKind == 4.0) {
        diffuse = .97;
      }
      gl_FragColor = vec4(color * diffuse, uOpacity);
    }
  `;
  const program = gl.createProgram();
  function attach(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  attach(gl.VERTEX_SHADER, vertexSource);
  attach(gl.FRAGMENT_SHADER, fragmentSource);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const locations = Object.fromEntries(
    ["Model", "Eye", "Right", "Up", "Forward", "Optics", "Color", "Kind", "Seed", "Opacity"]
      .map(name => [name, gl.getUniformLocation(program, "u" + name)])
  );
  const position = gl.getAttribLocation(program, "aPosition");
  const normal = gl.getAttribLocation(program, "aNormal");
  gl.enableVertexAttribArray(position);
  gl.enableVertexAttribArray(normal);
  let attachedMesh = null;
  const matrix = new Float32Array(16);

  function mesh(vertices) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    return { buffer, count: vertices.length / 6 };
  }

  function paint(shape, basis, point, color, kind, seed = 0, opacity = 1) {
    if (opacity <= .01) return;
    if (shape !== attachedMesh) {
      gl.bindBuffer(gl.ARRAY_BUFFER, shape.buffer);
      gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(normal, 3, gl.FLOAT, false, 24, 12);
      attachedMesh = shape;
    }
    for (let index = 0; index < 3; index++) matrix.set(basis[index], 4 * index);
    matrix.set(point, 12);
    matrix[15] = 1;
    gl.uniformMatrix4fv(locations.Model, false, matrix);
    gl.uniform3fv(locations.Color, color);
    gl.uniform1f(locations.Kind, kind);
    gl.uniform1f(locations.Seed, seed);
    gl.uniform1f(locations.Opacity, opacity);
    gl.drawArrays(gl.TRIANGLES, 0, shape.count);
  }

  return {
    mesh,
    paint,
    beforeFloor(camera) {
      if (gl.isContextLost()) throw new Error("WebGL-kontexten försvann.");
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform3fv(locations.Eye, camera.eye);
      gl.uniform3fv(locations.Right, camera.right);
      gl.uniform3fv(locations.Up, camera.up);
      gl.uniform3fv(locations.Forward, camera.forward);
      gl.uniform2f(locations.Optics, focal / camera.aspect, focal);
      gl.depthMask(false);
    },
    setDepthWrite(enabled) {
      gl.depthMask(enabled);
    },
    finish() {},
    resize(width, height) {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.8);
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
  };
}

function createRenderer(backend) {
  const { mesh, paint } = backend;
  const identity = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const vertical = [[1, 0, 0], [0, 0, -1], [0, 1, 0]];
  const flooring = mesh(planeMesh(4.5));
  const ropeMeshes = {
    up: mesh(curvedCord(true, mechanism.radius, .014)),
    down: mesh(curvedCord(false, mechanism.radius, .014)),
    line: mesh(cordStraight(.014))
  };
  const ropeEnd = mesh(lathe([[0, -.024], [.018, -.024], [.023, -.015], [.023, .017], [.018, .024], [0, .024]], 24));
  const metal = mesh(lathe([[0, -.036], [.155, -.036], [.175, -.029], [.179, -.021], [.170, -.013], [.142, -.008], [.140, 0], [.142, .008], [.170, .013], [.179, .021], [.175, .029], [.155, .036], [0, .036]], 60));
  const faces = mesh(lathe([[0, -.039], [.128, -.039], [.139, -.033], [.139, .033], [.128, .039], [0, .039]], 52));
  const hub = mesh(lathe([[0, -.057], [.039, -.057], [.047, -.048], [.047, .048], [.039, .057], [0, .057]], 32));
  const screw = mesh(lathe([[0, -.065], [.015, -.065], [.022, -.060], [.022, .06], [.015, .065], [0, .065]], 10));
  const holes = mesh(lathe([[0, -.0015], [.026, -.0015], [.026, .0015], [0, .0015]], 18));
  const eyelet = mesh(ring(.045, .009));
  const load = mesh(lathe([[0, -.165], [.168, -.165], [.205, -.145], [.213, -.125], [.211, .124], [.204, .146], [.177, .160], [0, .160]], 58));
  const handle = mesh(lathe([[0, -.12], [.024, -.12], [.037, -.107], [.038, .10], [.024, .12], [0, .12]], 25));
  const plate = mesh(stickMesh(.94, .102, .066));
  const hanger = mesh(stickMesh(.31, .079, .032));
  const shim = mesh(stickMesh(.26, .12, .05));
  const triangles = [];
  const woodPieces = [];
  const sticks = new Map();
  const colors = {
    wood: [.77, .55, .35],
    woodBack: [.69, .47, .28],
    marker: [.21, .53, .48],
    triangle: [.15, .55, .50],
    steel: [.35, .43, .43],
    rim: [.44, .53, .51],
    face: [.50, .59, .56],
    sprocket: [.19, .27, .26],
    screw: [.63, .67, .64],
    load: [.24, .33, .30],
    rope: [.57, .30, .145],
    bearing: [.11, .45, .43],
    active: [.77, .31, .09]
  };

  function stick(start, end, outward, phase, { shade = 0, highlight = false, width = .087 } = {}) {
    const span = length(subtract(end, start));
    const key = span.toFixed(5) + width;
    if (!sticks.has(key)) sticks.set(key, mesh(stickMesh(span, width, .038)));
    woodPieces.push({ start, end, outward, phase, shade, highlight, shape: sticks.get(key) });
  }

  const heights = [.10, .87, 1.64, 2.41, 3.19];
  for (const side of [-1, 1]) {
    const x = side * 1.37;
    const outward = [side, 0, 0];
    const front = .42;
    const back = -.43;
    for (const [j, y] of heights.entries()) {
      stick([x + side * .016, y, back - .035], [x + side * .016, y, front + .035], outward, .045 + j * .034, { shade: .25 });
      if (j === heights.length - 1) continue;
      const next = heights[j + 1];
      for (const z of [back, front]) {
        stick([x, y - .055, z], [x, next + .055, z], outward, .015 + j * .041, { width: .108 });
        stick([x - side * .038, y - .025, z], [x - side * .038, next + .075, z], outward, .055 + j * .041, { shade: .75 });
      }
      const horizontal = j % 2 === 0 ? [back, front] : [front, back];
      stick([x + side * .038, y, horizontal[0]], [x + side * .038, next, horizontal[1]], outward, .30 + j * .055 + (side + 1) * .018, { highlight: true });
      const ax = x + side * .064;
      const [az, bz] = horizontal;
      if (side === -1) {
        triangles.push(mesh(triangleMesh([ax, y + .055, az], [ax, next - .04, bz], [ax, y + .055, bz], outward)));
      }
    }
    for (const z of [-.49, .47]) {
      stick([x - .20, .04, z], [x + .20, .04, z], [0, 1, 0], .012, { width: .18, shade: .44 });
    }
    stick([x, .062, -.56], [x, .062, .56], [0, 1, 0], .020, { width: .115, shade: .35 });
  }

  const roof = [-1.40, -.70, 0, .70, 1.40];
  for (const z of [-.43, .42]) {
    for (const [j, x] of roof.entries()) {
      const next = roof[j + 1];
      if (next === undefined) continue;
      const normal = [0, 0, z < 0 ? -1 : 1];
      for (const y of [3.23, 3.68]) {
        stick([x - .065, y, z], [next + .065, y, z], normal, .62 + j * .037, { shade: .3, width: .098 });
      }
      stick([x - .03, 3.17, z * .91], [next + .04, 3.17, z * .91], normal, .65 + j * .047, { shade: .65 });
      const yPair = j % 2 === 0 ? [3.23, 3.68] : [3.68, 3.23];
      stick([x, yPair[0], z * 1.06], [next, yPair[1], z * 1.06], normal, .67 + j * .04, { highlight: true });
    }
  }
  for (const x of roof) {
    stick([x, 3.67, -.49], [x, 3.67, .49], [0, 1, 0], .76 + (x + 1.4) * .035, { shade: .48 });
  }
  stick([-.59, 3.20, .465], [.62, 3.20, .465], [0, 0, 1], .84, { shade: .65, width: .123 });

  function oriented(shape, a, b, normal, color, kind, seed, opacity) {
    const along = unit(subtract(b, a));
    const across = unit(cross(along, normal));
    const front = cross(across, along);
    paint(shape, [across, along, front], scale(add(a, b), .5), color, kind, seed, opacity);
  }

  function drawWood(state) {
    for (const [index, item] of woodPieces.entries()) {
      const fitted = smooth((state.assembly - item.phase) / .125);
      if (fitted <= .006) continue;
      const offset = scale([item.outward[0] * .58, .38, item.outward[2] * .72], 1 - fitted);
      const base = colors.wood.map((value, i) => lerp(value, colors.woodBack[i], item.shade) * (.93 + (index * 17 % 13) / 78));
      const color = base.map((value, i) => lerp(value, colors.marker[i], item.highlight ? state.structureGlow * .88 : 0));
      oriented(item.shape, add(item.start, offset), add(item.end, offset), item.outward, color, 1, index * .83, clamp(fitted * 2));
    }
  }

  function drawBlockBar(cx, y, z, isFixed, opacity) {
    oriented(plate, [cx - .47, y, z - .084], [cx + .47, y, z - .084], [0, 0, 1], colors.steel, 2, 0, opacity);
    if (isFixed) {
      for (const x of [-.47, .54]) {
        paint(shim, identity, [x, y + .168, z - .095], colors.woodBack, 1, x, opacity);
      }
    } else {
      paint(hanger, identity, [cx, y - .126, z - .081], colors.steel, 2, 0, opacity);
      paint(eyelet, identity, [cx, y - .29, z - .045], colors.screw, 2, 0, opacity);
    }
  }

  function drawWheel(wrap, rotation, opacity) {
    const { x, y, z } = wrap;
    const point = [x, y, z];
    paint(metal, identity, point, colors.rim, 2, 0, opacity);
    paint(faces, identity, point, colors.face, 2, 0, opacity);
    for (let index = 0; index < 6; index++) {
      const angle = index * Math.PI / 3 + rotation;
      paint(holes, identity, [x + .094 * Math.cos(angle), y + .094 * Math.sin(angle), z + .04], colors.sprocket, 2, 0, opacity);
    }
    paint(hub, identity, point, colors.steel, 2, 0, opacity);
    paint(screw, identity, point, colors.screw, 2, 0, opacity);
  }

  function drawRope(path, state, opacity) {
    for (const [index, part] of path.parts.entries()) {
      const isLesson = state.forces || state.motion || state.route >= 8.7;
      const traveling = state.route >= 0 && state.route < 8.7;
      const active = traveling && Math.floor(state.route) === index * 2;
      const visited = traveling && state.route > index * 2;
      const color = active ? colors.active : (isLesson || visited) && part.bearing ? colors.bearing : colors.rope;
      const start = part.from;
      const worldStart = [part.x, start, part.z];
      const lineLength = part.to - start;
      const basis = [[1, 0, 0], [0, Math.abs(lineLength), 0], [0, 0, 1]];
      paint(ropeMeshes.line, basis, [worldStart[0], Math.min(start, part.to), worldStart[2]], color, 3, start + index, opacity);
      if (index >= path.wraps.length) continue;
      const wrap = path.wraps[index];
      const wrapColor = traveling && Math.floor(state.route) === index * 2 + 1 ? colors.active : colors.rope;
      paint(ropeMeshes[wrap.down ? "down" : "up"], identity, [wrap.x, wrap.y, wrap.z], wrapColor, 3, index, opacity);
    }
  }

  function drawMechanism(state) {
    const opacity = smooth((state.assembly - .91) / .085);
    if (opacity < .01) return;
    const path = ropePath(state.lift);
    const { fixedY, movingY, radius, ropeZ } = mechanism;
    const lower = movingY + state.lift;
    drawBlockBar(.15, fixedY, ropeZ, true, opacity);
    drawBlockBar(-.15, lower, ropeZ, false, opacity);
    const spins = [1, -2, 3, -4];
    path.wraps.forEach((wrap, index) => drawWheel(wrap, spins[index] * state.lift / radius, opacity));
    drawRope(path, state, opacity);
    paint(eyelet, identity, [-.60, fixedY + .15, ropeZ], colors.screw, 2, 0, opacity);
    paint(ropeEnd, identity, [-.60, fixedY + .137, ropeZ + .004], colors.rope, 3, 0, opacity);
    paint(handle, identity, [.60, path.endY - .025, ropeZ], colors.wood, 1, .2, opacity);
    paint(eyelet, identity, [-.15, lower - .426, ropeZ - .045], colors.screw, 2, 0, opacity);
    paint(handle, vertical, [-.15, lower - .357, ropeZ - .045], colors.steel, 2, 0, opacity);
    paint(load, vertical, [-.15, lower - .616, ropeZ - .045], colors.load, 2, .5, opacity);
  }

  function draw(camera, state) {
    backend.beforeFloor(camera, state);
    paint(flooring, identity, [0, -.024, 0], colors.steel, 5, 0, state.motion ? .30 : 1);
    backend.setDepthWrite(true);
    drawWood(state);
    drawMechanism(state);
    if (state.structureGlow > 0) {
      backend.setDepthWrite(false);
      for (const triangle of triangles) {
        paint(triangle, identity, [0, 0, 0], colors.triangle, 4, 0, .20 * state.structureGlow);
      }
      backend.setDepthWrite(true);
    }
    backend.finish();
  }

  return { draw, resize: backend.resize };
}

function triangle(vertices, a, b, c, normalA, normalB = normalA, normalC = normalA) {
  vertices.push(...a, ...normalA, ...b, ...normalB, ...c, ...normalC);
}

function quad(vertices, corners, normals) {
  triangle(vertices, corners[0], corners[1], corners[2], normals[0], normals[1], normals[2]);
  triangle(vertices, corners[0], corners[2], corners[3], normals[0], normals[2], normals[3]);
}

function triangleMesh(a, b, c, normal) {
  const vertices = [];
  triangle(vertices, a, b, c, normal);
  return vertices;
}

function planeMesh(radius) {
  const vertices = [];
  const normal = [0, 1, 0];
  quad(vertices, [
    [-radius, 0, -radius], [-radius, 0, radius],
    [radius, 0, radius], [radius, 0, -radius]
  ], [normal, normal, normal, normal]);
  return vertices;
}

function lathe(profile, sides) {
  const vertices = [];
  for (let index = 0; index < profile.length - 1; index++) {
    const [r0, z0] = profile[index];
    const [r1, z1] = profile[index + 1];
    const dr = r1 - r0;
    const dz = z1 - z0;
    for (let side = 0; side < sides; side++) {
      const first = 2 * Math.PI * side / sides;
      const second = 2 * Math.PI * (side + 1) / sides;
      const a = [Math.cos(first), Math.sin(first)];
      const b = [Math.cos(second), Math.sin(second)];
      const na = unit([a[0] * dz, a[1] * dz, -dr]);
      const nb = unit([b[0] * dz, b[1] * dz, -dr]);
      quad(vertices, [
        [a[0] * r0, a[1] * r0, z0], [b[0] * r0, b[1] * r0, z0],
        [b[0] * r1, b[1] * r1, z1], [a[0] * r1, a[1] * r1, z1]
      ], [na, nb, nb, na]);
    }
  }
  return vertices;
}

function stickMesh(span, width, thickness) {
  const vertices = [];
  const radius = width / 2;
  const bevel = Math.min(.009, width * .09);
  const centerY = span / 2 - radius;
  const round = 9;
  const outline = [];

  for (const end of [0, 1]) {
    for (let step = 0; step <= round; step++) {
      const angle = Math.PI * (end + step / round);
      outline.push({ x: Math.cos(angle), y: Math.sin(angle), crown: end === 0 ? centerY : -centerY });
    }
  }

  const layers = [
    { depth: -thickness / 2, inset: bevel },
    { depth: -thickness / 2 + bevel, inset: 0 },
    { depth: thickness / 2 - bevel, inset: 0 },
    { depth: thickness / 2, inset: bevel }
  ];

  function point(index, layer) {
    const { x, y, crown } = outline[index];
    const { inset, depth } = layers[layer];
    return [x * (radius - inset), y * (radius - inset) + crown, depth];
  }

  for (let index = 0; index < outline.length; index++) {
    const next = (index + 1) % outline.length;
    for (let layer = 0; layer < layers.length - 1; layer++) {
      const corners = [point(index, layer), point(next, layer), point(next, layer + 1), point(index, layer + 1)];
      const normal = unit(cross(subtract(corners[1], corners[0]), subtract(corners[3], corners[0])));
      quad(vertices, corners, [normal, normal, normal, normal]);
    }
    for (const layer of [0, layers.length - 1]) {
      triangle(vertices, [0, 0, layers[layer].depth], point(index, layer), point(next, layer), [0, 0, layer > 0 ? 1 : -1]);
    }
  }
  return vertices;
}

function cordStraight(tube) {
  const vertices = [];
  for (let index = 0; index < 14; index++) {
    const a = index * Math.PI / 7;
    const b = (index + 1) * Math.PI / 7;
    const na = [Math.cos(a), 0, Math.sin(a)];
    const nb = [Math.cos(b), 0, Math.sin(b)];
    quad(vertices, [scale(na, tube), scale(nb, tube), add(scale(nb, tube), [0, 1, 0]), add(scale(na, tube), [0, 1, 0])], [na, nb, nb, na]);
  }
  return vertices;
}

function curvedCord(upper, radius, tube, full = false) {
  const vertices = [];
  const sides = 12;
  const segments = full ? 40 : 28;
  function sample(step, side) {
    const angle = full ? 2 * Math.PI * step / segments : Math.PI * (1 + (upper ? -1 : 1) * step / segments);
    const crossAngle = 2 * Math.PI * side / sides;
    const radial = [Math.cos(angle), Math.sin(angle), 0];
    const normal = [radial[0] * Math.cos(crossAngle), radial[1] * Math.cos(crossAngle), Math.sin(crossAngle)];
    return [add(scale(radial, radius), scale(normal, tube)), normal];
  }
  for (let step = 0; step < segments; step++) {
    for (let side = 0; side < sides; side++) {
      const samples = [sample(step, side), sample(step + 1, side), sample(step + 1, side + 1), sample(step, side + 1)];
      quad(vertices, samples.map(pair => pair[0]), samples.map(pair => pair[1]));
    }
  }
  return vertices;
}

function ring(radius, tube) {
  return curvedCord(true, radius, tube, true);
}

function createCanvasBackend(canvas, focal) {
  const context = canvas.getContext("2d", { alpha: true });
  if (!context) throw new Error("Det gick inte att skapa en rityta");
  const light = unit([-.65, .95, .53]);
  const fill = unit([.71, .31, -.72]);
  const sheen = unit([-.48, .82, .47]);
  const triangles = [];
  let camera;
  let focus;
  let cx;
  let cy;
  let width;
  let height;
  let ratio;

  function project(x, y, z) {
    const [ex, ey, ez] = camera.eye;
    const px = x - ex;
    const py = y - ey;
    const pz = z - ez;
    const r = camera.right;
    const u = camera.up;
    const f = camera.forward;
    const depth = f[0] * px + f[1] * py + f[2] * pz;
    return [
      cx + (r[0] * px + r[1] * py + r[2] * pz) * focus / depth,
      cy - (u[0] * px + u[1] * py + u[2] * pz) * focus / depth,
      depth
    ];
  }

  function floor(opacity) {
    const direction = camera.up[1] || 1;
    context.save();
    context.strokeStyle = "#798676";
    context.lineWidth = .55;
    for (let i = -10; i <= 10; i++) {
      const value = i / 4;
      const spread = Math.max(.40, 2.65 - Math.abs(value) * .58);
      const a = project(value, -.025, -spread * .54);
      const b = project(value, -.025, spread * .54);
      const c = project(-spread, -.025, value * .57);
      const d = project(spread, -.025, value * .57);
      context.globalAlpha = opacity * (.17 - Math.abs(i) * .011);
      context.beginPath();
      context.moveTo(a[0], a[1]);
      context.lineTo(b[0], b[1]);
      context.moveTo(c[0], c[1]);
      context.lineTo(d[0], d[1]);
      context.stroke();
    }
    for (const [location, spread, alpha] of [[0, 1.23, .14], [-1.37, .49, .25], [1.37, .49, .25]]) {
      const origin = project(location, -.03, 0);
      const end = project(location + spread, -.03, 0);
      const edge = project(location, -.03, .61);
      const radius = Math.max(12, Math.abs(origin[0] - end[0]));
      const flatten = Math.max(.10, Math.abs(origin[1] - edge[1]) / radius) / direction;
      context.save();
      context.translate(origin[0], origin[1]);
      context.scale(1, flatten);
      const gradient = context.createRadialGradient(0, 0, 0, 0, 0, radius);
      gradient.addColorStop(0, `rgba(52,55,42,${opacity * alpha})`);
      gradient.addColorStop(1, "rgba(52,55,42,0)");
      context.fillStyle = gradient;
      context.globalAlpha = 1;
      context.fillRect(-radius, -radius, radius * 2, radius * 2);
      context.restore();
    }
    context.restore();
  }

  function paint(shape, basis, point, color, kind, seed = 0, opacity = 1) {
    if (opacity <= .01) return;
    if (kind === 5) {
      floor(opacity);
      return;
    }
    const [bx, by, bz] = basis;
    const [px, py, pz] = point;
    const faces = shape.faces;
    const points = shape.points;
    const needed = new Array(points.length);
    const eye = camera.eye;
    const ex = eye[0] - px;
    const ey = eye[1] - py;
    const ez = eye[2] - pz;
    const lengthEye = Math.hypot(ex, ey, ez);
    const half = unit([sheen[0] + ex / lengthEye, sheen[1] + ey / lengthEye, sheen[2] + ez / lengthEye]);
    const shades = new Map();

    function projection(index) {
      if (!needed[index]) {
        const [x, y, z] = points[index];
        needed[index] = project(px + bx[0] * x + by[0] * y + bz[0] * z, py + bx[1] * x + by[1] * y + bz[1] * z, pz + bx[2] * x + by[2] * y + bz[2] * z);
      }
      return needed[index];
    }

    for (const face of faces) {
      const [first, second, third, nx, ny, nz, ox, oy, oz] = face;
      const x = bx[0] * nx + by[0] * ny + bz[0] * nz;
      const y = bx[1] * nx + by[1] * ny + bz[1] * nz;
      const z = bx[2] * nx + by[2] * ny + bz[2] * nz;
      const checkX = ex - bx[0] * ox - by[0] * oy - bz[0] * oz;
      const checkY = ey - bx[1] * ox - by[1] * oy - bz[1] * oz;
      const checkZ = ez - bx[2] * ox - by[2] * oy - bz[2] * oz;
      if (kind !== 4 && checkX * x + checkY * y + checkZ * z <= 0) continue;
      const a = projection(first);
      const b = projection(second);
      const c = projection(third);
      const depth = (a[2] + b[2] + c[2]) / 3;
      if (depth <= .12 || Math.max(a[0], b[0], c[0]) < 0 || Math.min(a[0], b[0], c[0]) > width
        || Math.max(a[1], b[1], c[1]) < 0 || Math.min(a[1], b[1], c[1]) > height) continue;
      const diffuse = kind === 4 ? .98 : .67 + Math.max(0, x * light[0] + y * light[1] + z * light[2]) * .36
        + Math.max(0, x * fill[0] + y * fill[1] + z * fill[2]) * .16;
      const shine = Math.max(0, x * half[0] + y * half[1] + z * half[2]);
      const glint = kind === 2 ? Math.pow(shine, 28) * .36 + Math.pow(shine, 6) * .12 : kind === 1 ? Math.pow(shine, 17) * .045 : 0;
      const texture = kind === 1 ? .99 + Math.sin(ox * 134 + oz * 90 + seed) * .021 : kind === 2 ? 1 + .02 * Math.sin(Math.hypot(ox, oy) * 270) : 1;
      const shade = Math.round(diffuse * texture * 36) / 36;
      const gloss = Math.round(glint * 54) / 54;
      const key = shade * 100 + gloss;
      let style = shades.get(key);
      if (!style) {
        style = `rgb(${color.map(channel => Math.round(clamp(channel * shade + gloss) * 255)).join(",")})`;
        shades.set(key, style);
      }
      triangles.push({ a, b, c, depth, style, opacity });
    }
  }

  return {
    mesh(vertices) {
      const mapping = new Map();
      const points = [];
      const faces = [];
      for (let offset = 0; offset < vertices.length; offset += 18) {
        const indices = [];
        const normal = [0, 0, 0];
        const centroid = [0, 0, 0];
        for (let i = 0; i < 3; i++) {
          const index = offset + i * 6;
          const point = vertices.slice(index, index + 3);
          const key = point.map(value => Math.round(value * 1e6)).join(",");
          if (!mapping.has(key)) {
            mapping.set(key, points.length);
            points.push(point);
          }
          indices.push(mapping.get(key));
          for (let axis = 0; axis < 3; axis++) {
            normal[axis] += vertices[index + 3 + axis] / 3;
            centroid[axis] += point[axis] / 3;
          }
        }
        faces.push([...indices, ...unit(normal), ...centroid]);
      }
      return { points, faces };
    },
    paint,
    setDepthWrite() {},
    beforeFloor(nextCamera) {
      camera = nextCamera;
      focus = height * .5 * focal;
      cx = width * .5;
      cy = height * .5;
      triangles.length = 0;
      context.clearRect(0, 0, width, height);
    },
    finish() {
      triangles.sort((a, b) => b.depth - a.depth);
      context.lineWidth = .60;
      context.lineJoin = "round";
      let style = "";
      let opacity = 0;
      let hasPath = false;
      function flush() {
        if (!hasPath) return;
        context.globalAlpha = opacity;
        context.fillStyle = style;
        context.strokeStyle = style;
        context.fill();
        if (opacity >= .8) context.stroke();
      }
      for (const face of triangles) {
        if (style !== face.style || opacity !== face.opacity) {
          flush();
          style = face.style;
          opacity = face.opacity;
          context.beginPath();
          hasPath = true;
        }
        context.moveTo(face.a[0], face.a[1]);
        context.lineTo(face.b[0], face.b[1]);
        context.lineTo(face.c[0], face.c[1]);
        context.closePath();
      }
      flush();
      context.globalAlpha = 1;
    },
    resize(w, h) {
      width = w;
      height = h;
      ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
  };
}

if (typeof document !== "undefined") startPresentation();
