import { describe, expect, it } from "vitest";
import { DB_STEPS, DEG_STEPS, decadeExponents, formatDecade, niceTicks } from "./scale";

describe("niceTicks", () => {
  it("目盛りが多すぎない最小の間隔を選び、範囲を間隔の倍数に広げる", () => {
    // 10 dB 間隔だと -50〜10 で 7 個になるので、20 dB 間隔にする
    expect(niceTicks(-43, 3, DB_STEPS)).toEqual({ min: -60, max: 20, ticks: [-60, -40, -20, 0, 20] });
    expect(niceTicks(-180, -90, DEG_STEPS).ticks).toEqual([-180, -150, -120, -90]);
  });

  it("値が一定なら、上下に 1 目盛りずつ広げる", () => {
    expect(niceTicks(0, 0, DB_STEPS)).toEqual({ min: -1, max: 1, ticks: [-1, 0, 1] });
  });
});

describe("decadeExponents / formatDecade", () => {
  it("範囲に入る 10 のべき乗", () => {
    expect(decadeExponents(0.01, 1000)).toEqual([-2, -1, 0, 1, 2, 3]);
  });

  it("見やすい表記にする", () => {
    expect([-2, 0, 3, 5].map(formatDecade)).toEqual(["0.01", "1", "1000", "1e5"]);
  });
});
