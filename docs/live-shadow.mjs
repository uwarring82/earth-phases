// Spherical radii in km. Approximate for display, not for timing contacts.
const earth = 6378.137, moon = 1737.4, sun = 695700;
const acos = value => Math.acos(Math.max(-1, Math.min(1, value)));

// Fraction of direct sunlight reaching a point on Earth. The renderer
// handles the day/night boundary separately. Ignore solar limb darkening,
// atmospheric refraction and surface relief.
export function eclipseAt({moon: [mx, my, mz], light: [lx, ly, lz], sunDistance}) {
  const sx = lx*sunDistance, sy = ly*sunDistance, sz = lz*sunDistance;
  // Reject frames where the penumbral cone misses Earth. In an axial
  // section its edge is a common inner tangent of the Moon and Sun.
  const dx = sx-mx, dy = sy-my, dz = sz-mz;
  const distance = Math.hypot(dx, dy, dz);
  const along = (mx*dx + my*dy + mz*dz) / distance;
  if (along <= 0) return null;
  const across = Math.sqrt(Math.max(0, mx*mx + my*my + mz*mz - along*along));
  const sin = (sun + moon) / distance;
  if (across*Math.sqrt(1 - sin*sin) - along*sin > earth + moon) return null;

  return (x, y, z) => {
    x *= earth; y *= earth; z *= earth;
    const ax = sx-x, ay = sy-y, az = sz-z;
    const bx = mx-x, by = my-y, bz = mz-z;
    const ds = Math.sqrt(ax*ax + ay*ay + az*az);
    const dm = Math.sqrt(bx*bx + by*by + bz*bz);
    const separation = acos((ax*bx + ay*by + az*bz) / (ds*dm));
    const rs = Math.asin(sun/ds), rm = Math.asin(moon/dm);
    if (separation >= rs + rm) return 1;
    if (separation <= Math.abs(rs - rm)) return Math.max(0, 1 - (rm/rs)**2);

    // Overlap of two small, uniform apparent discs in solar angular radii.
    const d = separation/rs, r = rm/rs;
    const chord = (1 + d*d - r*r) / (2*d);
    const alpha = acos(chord), beta = acos((d - chord)/r);
    const area = alpha + r*r*beta - d*Math.sin(alpha);
    return Math.max(0, Math.min(1, 1 - area/Math.PI));
  };
}
