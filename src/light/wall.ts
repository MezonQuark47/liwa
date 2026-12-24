/** The most pictures that can have the shade kept off them at once. */
export const MOST = 48;

/** Sun through carved screens and palm leaves, as something the whole page is multiplied with. */
export const WALL = /* glsl */ `
out vec4 result;
uniform vec2 size;
uniform float density;
uniform float scroll;
uniform float clock;
uniform float lean;
uniform vec3 light;
uniform vec3 shade;
/** Middle and half size of every picture in sight, how round its corners are, and how much of the shade is kept off it. */
uniform int count;
uniform vec4 places[${MOST}];
uniform float corners[${MOST}];
uniform float lifted[${MOST}];
uniform sampler2D frond;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
/** Two squares, one of them standing on its corner, make a star of eight points. */
float star(vec2 p, float r) {
  vec2 a = abs(p);
  return min(max(a.x, a.y), (a.x + a.y) * 0.70711) - r;
}
float screen(vec2 p) {
  vec2 q = fract(p) - 0.5;
  vec2 k = fract(p + 0.5) - 0.5;
  return min(star(q, 0.335), (abs(k.x) + abs(k.y)) * 0.70711 - 0.115);
}
float arch(vec2 p, float wide, float high) {
  float body = max(abs(p.x) - wide, p.y - high);
  float up = -p.y;
  vec2 q = vec2(abs(p.x) + wide * 0.55, p.y);
  float top = length(q) - wide * 1.55;
  return up > 0.0 ? top : body;
}
float leaves(vec2 p, vec2 root, float turn, float grow, float blur) {
  float sway = 0.035 * sin(clock * 0.62 + root.x * 3.0) + 0.018 * sin(clock * 1.7 + root.y * 5.0);
  float a = turn + sway;
  vec2 q = p - root;
  q = vec2(q.x * cos(a) + q.y * sin(a), q.y * cos(a) - q.x * sin(a)) / grow;
  q.x += 0.05 * sin(q.y * 5.0 + clock * 1.1) * q.y;
  vec2 uv = vec2(q.x + 0.5, q.y);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
  return textureLod(frond, uv, blur).r;
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, size.y * density - gl_FragCoord.y) / density;
  vec2 wall = vec2(px.x - size.x * 0.5, px.y + scroll * 0.42) / 760.0;
  // The sun comes in from the side, so everything on the wall leans and stretches.
  vec2 w = vec2(wall.x * 0.92 + 0.10, wall.y - wall.x * lean);
  float far = clamp(0.5 + wall.x * sign(lean + 0.0001) * 0.55, 0.0, 1.0);
  float soft = mix(0.010, 0.042, far);

  float row = floor((w.y + 0.65) / 2.45);
  vec2 q = vec2(w.x + row * 0.71, w.y - row * 2.45 - 0.20);
  float column = floor(q.x / 1.36 + 0.5);
  q.x -= column * 1.36;
  float window = smoothstep(soft, -soft, arch(q, 0.50, 1.32));
  float carved = smoothstep(soft * 4.4, -soft * 4.4, screen(vec2(q.x, q.y) * 4.4 + vec2(0.5, 0.18)));
  // The carving fills the head of the window. Below it the light falls in freely.
  float below = smoothstep(0.30 - soft, 0.30 + soft, q.y);
  float bar = smoothstep(soft, -soft, abs(q.y - 0.285) - 0.022);
  float open = window * mix(carved * 0.96, 1.0, below) * (1.0 - bar * 0.9);

  float blur = mix(2.2, 4.6, far);
  float palm = max(leaves(w, vec2(-1.25 + 0.4 * row, 2.45 * row - 0.55), 0.62, 1.55, blur), leaves(w, vec2(1.35 - 0.5 * row, 2.45 * row - 0.30), -0.75, 1.75, blur));
  open *= 1.0 - 0.82 * palm;

  vec3 color = mix(shade, light, open);

  // A picture keeps its own colours. Around the one somebody points at, the light spills over the wall.
  float bare = 0.0, spill = 0.0;
  for (int i = 0; i < count; i++) {
    vec2 box = abs(px - places[i].xy) - places[i].zw + corners[i];
    float edge = length(max(box, 0.0)) + min(max(box.x, box.y), 0.0) - corners[i];
    bare = max(bare, lifted[i] * smoothstep(0.0, -2.0, edge));
    spill = max(spill, smoothstep(0.75, 1.0, lifted[i]) * smoothstep(60.0, 0.0, edge));
  }
  color = mix(mix(color, light, spill), vec3(1.0), bare);

  // Hand-smoothed plaster catches the light a little unevenly.
  vec2 grainy = vec2(px.x, px.y + scroll);
  float trowel = noise(grainy / vec2(210.0, 90.0)) * 0.6 + noise(grainy / 47.0) * 0.28 + noise(grainy / 13.0) * 0.12;
  color *= 0.975 + 0.05 * trowel;
  float dither = hash(gl_FragCoord.xy) - 0.5;
  result = vec4(color + dither / 200.0, 1.0);
}`;

/** The shadow of one palm leaf, white on black. */
export function drawFrond(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#000";
  c.fillRect(0, 0, 1024, 1024);
  c.fillStyle = c.strokeStyle = "#fff";
  const spine = (t: number) => ({ x: 512 + 70 * Math.sin(t * 2.2) - 40 * t, y: 40 + 930 * t });
  c.lineWidth = 13;
  c.lineCap = "round";
  c.beginPath();
  for (let t = 0; t <= 1; t += 0.02) c.lineTo(spine(t).x, 1024 - spine(t).y);
  c.stroke();
  for (let i = 0; i < 46; i++) {
    const t = 0.14 + (0.86 * i) / 46;
    const from = spine(t);
    for (const side of [-1, 1]) {
      const long = 420 * Math.sin(Math.PI * (0.12 + 0.80 * t)) ** 0.75 * (0.92 + 0.16 * Math.sin(i * 7.3 + side));
      const angle = 0.42 + 0.62 * t + 0.05 * Math.sin(i * 3.1);
      const tip = { x: from.x + side * long * Math.cos(angle), y: from.y + long * Math.sin(angle) - 0.00042 * long * long };
      const middle = { x: (from.x + tip.x) / 2, y: (from.y + tip.y) / 2 + long * 0.09 };
      const wide = 9 + 5 * Math.sin(Math.PI * t);
      c.beginPath();
      c.moveTo(from.x, 1024 - from.y);
      c.quadraticCurveTo(middle.x + wide, 1024 - middle.y - wide, tip.x, 1024 - tip.y);
      c.quadraticCurveTo(middle.x - wide, 1024 - middle.y + wide, from.x, 1024 - from.y);
      c.fill();
    }
  }
  return canvas;
}
