// Screen-space width keeps isolines equally crisp on flat and steep ground.
float isoline(float value, float pixels) {
  float distanceToLine = abs(fract(value - 0.5) - 0.5) / max(fwidth(value), 1e-5);
  return 1.0 - smoothstep(pixels * 0.5 - 0.5, pixels * 0.5 + 0.5, distanceToLine);
}
