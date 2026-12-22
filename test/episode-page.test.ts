import { describe, expect, it } from "vitest";
import { parseEpisodeTitle } from "../src/lib/format.ts";

describe("parseEpisodeTitle", () => {
  it("splits number, main title and guest", () => {
    expect(parseEpisodeTitle("#33 OpenTelemetryの仕様 | ymotongpoo")).toEqual({
      number: 33,
      main: "OpenTelemetryの仕様",
      guest: "ymotongpoo",
    });
    expect(parseEpisodeTitle("#3 ファイル改ざんに張る「kekkai」")).toEqual({
      number: 3,
      main: "ファイル改ざんに張る「kekkai」",
      guest: null,
    });
  });
});
