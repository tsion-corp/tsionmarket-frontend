// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useSidebarCollapsed } from "@/hooks/use-sidebar-collapsed";

describe("useSidebarCollapsed", () => {
  beforeEach(() => window.localStorage.clear());

  it("starts expanded and persists a collapse toggle", () => {
    const { result } = renderHook(() => useSidebarCollapsed());

    expect(result.current.collapsed).toBe(false);
    act(() => result.current.toggle());

    expect(result.current.collapsed).toBe(true);
    expect(window.localStorage.getItem("wsws.sidebar.collapsed")).toBe("true");
  });

  it("restores a valid persisted preference", () => {
    window.localStorage.setItem("wsws.sidebar.collapsed", "true");
    const { result } = renderHook(() => useSidebarCollapsed());

    expect(result.current.collapsed).toBe(true);
  });
});
