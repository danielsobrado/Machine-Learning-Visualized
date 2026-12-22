const int WELLS = __WELLS__;
const int RIPPLES = __RIPPLES__;
const int STOPS = __STOPS__;

uniform float uBowl;
uniform vec4 uWells[WELLS];
uniform vec4 uRipples[RIPPLES];
uniform vec3 uRamp[STOPS];
uniform vec2 uRange;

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
