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

describe("subsystemFileName", () => {
  it("同じフォルダのファイル名だけを受け付け、.json を付ける", async () => {
    const { subsystemFileName, suggestedSubsystemName } = await import("./folder");
    expect(subsystemFileName("sub")).toBe("sub.json");
    expect(subsystemFileName(" sub.json ")).toBe("sub.json");
    expect(subsystemFileName("dir/sub.json")).toBeUndefined();
    expect(subsystemFileName("..\\sub")).toBeUndefined();
    expect(subsystemFileName(".hidden")).toBeUndefined();
    expect(subsystemFileName("  ")).toBeUndefined();
    expect(suggestedSubsystemName("G_{1}")).toBe("G_1.json");
    expect(suggestedSubsystemName("\\omega")).toBe("omega.json");
    expect(suggestedSubsystemName("{}")).toBe("subsystem.json");
  });
});
