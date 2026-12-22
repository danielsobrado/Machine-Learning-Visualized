#version 300 es
precision highp float;

const int WELLS = __WELLS__;
const int RIPPLES = __RIPPLES__;
const int STOPS = __STOPS__;

uniform vec2 uResolution;
uniform float uPixelRatio;
uniform float uBowl;
uniform vec4 uWells[WELLS];
uniform vec4 uRipples[RIPPLES];
uniform vec3 uRamp[STOPS];
uniform vec2 uRange;
uniform vec2 uLight;
uniform float uBands;
uniform float uLinesPerBand;
uniform float uReveal;
uniform float uReliefDepth;

out vec4 outColor;

vec3 surfaceAt(vec2 p) {
  float height = uBowl * dot(p, p);
  vec2 slope = 2.0 * uBowl * p;
  for (int i = 0; i < WELLS; i++) {
    vec2 d = p - uWells[i].xy;
    float well = uWells[i].z * exp(-uWells[i].w * dot(d, d));
    height -= well;
    slope += 2.0 * uWells[i].w * well * d;
  }
  for (int i = 0; i < RIPPLES; i++) {
    float angle = dot(uRipples[i].xy, p) + uRipples[i].z;
    height += uRipples[i].w * sin(angle);
    slope += uRipples[i].w * cos(angle) * uRipples[i].xy;
  }
  return vec3(height, slope);
}

vec3 rampAt(float t) {
  float scaled = clamp(t, 0.0, 1.0) * float(STOPS - 1);
  int index = min(int(scaled), STOPS - 2);
  return mix(uRamp[index], uRamp[index + 1], scaled - float(index));
}

// Screen-space width keeps isolines equally crisp on flat and steep ground.
float isoline(float value, float pixels) {
  float distanceToLine = abs(fract(value - 0.5) - 0.5) / max(fwidth(value), 1e-5);
  return 1.0 - smoothstep(pixels * 0.5 - 0.5, pixels * 0.5 + 0.5, distanceToLine);
}

void main() {
  vec2 p = (2.0 * gl_FragCoord.xy - uResolution) / uResolution.y;
  vec3 surface = surfaceAt(p);
  float span = uRange.y - uRange.x;
  float depth = clamp(1.0 - (surface.x - uRange.x) / span, 0.0, 1.0);

  float banded = depth * uBands;
  float step01 = (floor(banded) + 0.5) / uBands;
  float shelf = fract(banded);
  vec3 color = rampAt(mix(step01, depth, 0.35));

  vec3 normal = normalize(vec3(-surface.yz / span, uReliefDepth));
  vec3 light = normalize(vec3(uLight, 0.75));
  float relief = dot(normal, light) - light.z;
  color *= 1.0 + relief * 0.34;

  // A soft shadow under each shelf separates the tints like cut paper.
  color *= 1.0 - 0.10 * exp(-shelf * 9.0) * step(0.5, floor(banded));

  // Tanaka's illuminated contours: weight and tone follow the angle to the light.
  vec2 aspect = length(surface.yz) > 1e-5 ? normalize(-surface.yz) : vec2(0.0);
  float facing = dot(aspect, normalize(uLight));
  vec3 lineColor = mix(uRamp[STOPS - 1], vec3(1.0), smoothstep(-0.15, 0.35, facing));
  float major = isoline(banded, (0.7 + 1.5 * abs(facing)) * uPixelRatio);
  float minor = isoline(banded * uLinesPerBand, 0.8 * uPixelRatio);
  // The deepest point rests exactly on a band edge, where a line would only be noise.
  float open = 1.0 - smoothstep(uBands - 0.12, uBands - 0.04, banded);
  color = mix(color, lineColor, minor * open * 0.20);
  color = mix(color, lineColor, major * open * (0.45 + 0.45 * abs(facing)));

  float flooded = smoothstep(1.0 - uReveal * 1.15, 1.08 - uReveal * 1.08, depth);
  color = mix(uRamp[0], color, uReveal >= 1.0 ? 1.0 : flooded);
  outColor = vec4(color, 1.0);
}
