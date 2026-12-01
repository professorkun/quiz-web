// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RouteLoading } from "./RouteLoading";

describe("RouteLoading", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("100ms 内不渲染骨架：预热后的秒开不该闪一下灰条", () => {
    vi.useFakeTimers();
    const { container } = render(<RouteLoading />);
    expect(container.querySelector(".skeleton")).toBeNull();
  });

  it("超过 200ms 才出现骨架，且带 aria-busy 标记", () => {
    vi.useFakeTimers();
    const { container } = render(<RouteLoading />);
    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(container.querySelectorAll(".skeleton").length).toBeGreaterThan(0);
    expect(container.querySelector(".route-loading")?.getAttribute("aria-busy")).toBe("true");
  });
});
