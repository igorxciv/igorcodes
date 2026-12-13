import { Color } from "three";

// Local wall-clock hours, independent of location and the page theme.
// Altitude scales the scene's existing key light, so even at dusk the
// shadow stays on the same side of the subject.
const moon = { tint: "#89afff", altitude: 0.92, intensity: 0.87 };
const stops = [
  { hour: 0, ...moon },
  { hour: 4.5, ...moon },
  { hour: 6.5, tint: "#ffad9c", altitude: 0.76, intensity: 0.97 },
  { hour: 12.5, tint: "#fff9e7", altitude: 1.38, intensity: 1.09 },
  { hour: 18, tint: "#ff9a50", altitude: 0.72, intensity: 1 },
  { hour: 21.5, ...moon },
  { hour: 24, ...moon },
];

const CLOCK_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

// Keep the environment map and static materials. Only the direct light,
// sky fill and shadow direction need to change with the clock.
export function lightLandscape(stage, look, light) {
  const { sun, hemisphere, renderer } = stage;
  sun.color.set(look.sun).lerp(light.tint, 0.42);
  sun.intensity = look.sunIntensity * light.intensity;
  hemisphere.color.set(look.sky).lerp(light.tint, 0.12);
  const [x, y, z] = look.sunPosition;
  const height = y * light.altitude;
  if (
    sun.position.x !== x ||
    sun.position.y !== height ||
    sun.position.z !== z
  ) {
    sun.position.set(x, height, z);
    renderer.shadowMap.needsUpdate = true;
  }
}

export function lightAt(localHour) {
  const hour = localHour % 24;
  const end = stops.findIndex((stop) => stop.hour > hour);
  const a = stops[end - 1];
  const b = stops[end];
  const t = (hour - a.hour) / (b.hour - a.hour);
  const mix = t * t * (3 - 2 * t);
  return {
    tint: new Color(a.tint).lerp(new Color(b.tint), mix),
    altitude: a.altitude + (b.altitude - a.altitude) * mix,
    intensity: a.intensity + (b.intensity - a.intensity) * mix,
  };
}

// Sample on the scene's own animation loop. No timer keeps running when
// the tab is hidden, the hero scrolls out of view or the scene is removed.
export function createLightClock(
  apply,
  preview = new URLSearchParams(location.search).get("time"),
) {
  const match = CLOCK_TIME.exec(preview);
  const fixed = match ? Number(match[1]) + Number(match[2]) / 60 : null;
  let lastTheme = null;
  let next = 0;
  return (now, theme) => {
    if (theme === lastTheme && now < next) {
      return;
    }
    const date = new Date();
    const hour = fixed ?? date.getHours() + date.getMinutes() / 60;
    apply(theme, lightAt(hour));
    lastTheme = theme;
    next = fixed === null ? now + (60 - date.getSeconds()) * 1000 : Infinity;
  };
}
