import { describe, expect, it } from "vitest";
import { baseName, withJsonExtension } from "./file";

describe("withJsonExtension", () => {
  it("拡張子がなければ .json を付ける", () => {
    expect(withJsonExtension("feedback")).toBe("feedback.json");
    expect(withJsonExtension(" feedback.JSON ")).toBe("feedback.JSON");
  });

  it("空なら undefined", () => {
    expect(withJsonExtension("  ")).toBeUndefined();
  });
});

describe("baseName", () => {
  it("拡張子を除く", () => {
    expect(baseName("feedback.json")).toBe("feedback");
    expect(baseName("v1.2.json")).toBe("v1.2");
    expect(baseName(".json")).toBe("diagram");
  });
});
