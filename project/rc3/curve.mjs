export const levels = [200, 300, 1001, 1600, 2200, 3000, 10000];

// Ramp a change to the mature anchor without changing the 200-layer value.
// An optional new derivative starts at 300 and keeps the two segments continuous.
export function anchorAdjustment(curve, layers, priorSlope) {
  if (!curve?.rc3 || layers <= 200) return 0;
  const { anchorDelta = 0, longSlope } = curve.rc3;
  return anchorDelta * Math.min(1, (layers - 200) / 100) +
    (longSlope === undefined ? 0 : (longSlope - priorSlope) * Math.max(0, layers - 300));
}

export function bondAnchorAdjustment(curve, layers, priorSlope, field) {
  return field === 'slope' ? anchorAdjustment(curve, layers, priorSlope) : 0;
}

export function validateAnchor(curve) {
  const { anchorDelta = 0, longSlope } = curve.rc3 ?? {};
  const earlySlope = curve.rc2Slope200To300 ?? curve.perLayer ?? curve.slope;
  if (!Number.isFinite(anchorDelta) || !Number.isFinite(earlySlope) ||
      earlySlope + anchorDelta / 100 < 0 ||
      (longSlope !== undefined && (!Number.isFinite(longSlope) || longSlope < 0 ||
        curve.tail || curve.quadratic))) throw new RangeError('Invalid RC3 growth segment');
}
