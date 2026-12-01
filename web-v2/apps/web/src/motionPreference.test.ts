// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { applyMotionMode, readMotionMode, saveMotionMode } from "./motionPreference";

describe("界面动效偏好", () => {
  beforeEach(() => {
    globalThis.localStorage?.clear();
    delete globalThis.document.documentElement.dataset["motion"];
  });

  afterEach(() => {
    globalThis.localStorage?.clear();
    delete globalThis.document.documentElement.dataset["motion"];
  });

  it("默认跟随系统，不写存储", () => {
    expect(readMotionMode()).toBe("system");
    expect(globalThis.localStorage?.length).toBe(0);
  });

  it("选始终播放后写存储并在 <html> 打 data-motion", () => {
    saveMotionMode("full");
    expect(readMotionMode()).toBe("full");
    expect(globalThis.document.documentElement.dataset["motion"]).toBe("full");
    expect(globalThis.localStorage?.getItem("quiz:motion:full")).toBe("1");
  });

  it("切回跟随系统会摘掉 data-motion", () => {
    saveMotionMode("full");
    applyMotionMode("system");
    expect(globalThis.document.documentElement.dataset["motion"]).toBeUndefined();
    expect(readMotionMode()).toBe("full"); // 只改 DOM 不落盘
  });
});
