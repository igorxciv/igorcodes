import assert from "node:assert/strict";
import { test } from "node:test";

import { createLightClock, lightAt } from "../assets/js/scene-light.mjs";

test("light is continuous through midnight and gradual over the entire day", () => {
  assert.deepEqual(lightAt(0), lightAt(24));
  let previous = lightAt(0);
  for (let minute = 1; minute <= 1440; minute++) {
    const current = lightAt(minute / 60);
    assert.ok(current.altitude > 0 && current.intensity > 0);
    assert.ok(Math.abs(current.altitude - previous.altitude) < 0.01);
    assert.ok(Math.abs(current.intensity - previous.intensity) < 0.01);
    for (const channel of ["r", "g", "b"]) {
      assert.ok(
        Math.abs(current.tint[channel] - previous.tint[channel]) < 0.01,
      );
    }
    previous = current;
  }
  assert.ok(lightAt(12.5).altitude > lightAt(18).altitude);
  assert.ok(lightAt(18).tint.r > lightAt(0).tint.r);
  assert.ok(lightAt(0).tint.b > lightAt(18).tint.b);
});

test("a preview fixes the light and still responds to a theme change", () => {
  for (const [preview, hour] of [
    ["00:00", 0],
    ["06:30", 6.5],
    ["23:59", 23 + 59 / 60],
  ]) {
    const samples = [];
    const update = createLightClock(
      (theme, light) => samples.push({ theme, light }),
      preview,
    );
    update(0, "dark");
    update(120_000, "dark");
    update(120_001, "light");
    assert.deepEqual(samples, [
      { theme: "dark", light: lightAt(hour) },
      { theme: "light", light: lightAt(hour) },
    ]);
  }
});

test("missing or invalid previews follow local minutes and catch up after a pause", (t) => {
  const start = new Date(2026, 4, 1, 12, 29, 45);
  t.mock.timers.enable({ apis: ["Date"], now: start });
  for (const preview of [null, "", "24:00", "7:15", "18:60", "12:30x"]) {
    const samples = [];
    const update = createLightClock((_, light) => samples.push(light), preview);
    t.mock.timers.setTime(start.getTime());
    update(0, "light");
    update(14_999, "light");
    t.mock.timers.tick(15_000);
    update(15_000, "light");
    t.mock.timers.tick(3_600_000);
    update(3_615_000, "light");
    assert.deepEqual(samples, [
      lightAt(12 + 29 / 60),
      lightAt(12.5),
      lightAt(13.5),
    ]);
  }
});
