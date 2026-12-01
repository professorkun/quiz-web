import { describe, expect, it } from "vitest";

import { MemoryKeyValueStore } from "./kv.js";

describe("KeyValueStore.listByPrefix", () => {
  it("只返回该前缀的键值，其它前缀不受影响", async () => {
    const kv = new MemoryKeyValueStore();
    await kv.set("attempt:sqlserver:a", "1");
    await kv.set("attempt:sqlserver:b", "2");
    await kv.set("progress:sqlserver:q1", "3");
    await kv.set("other", "4");

    const rows = await kv.listByPrefix("attempt:sqlserver:");
    expect([...rows.entries()]).toEqual([
      ["attempt:sqlserver:a", "1"],
      ["attempt:sqlserver:b", "2"],
    ]);
  });

  it("没有该前缀时返回空表（不是 undefined）", async () => {
    const kv = new MemoryKeyValueStore();
    const rows = await kv.listByPrefix("nope:");
    expect(rows.size).toBe(0);
  });
});
