import { describe, expect, it } from "vitest";
import { normalizeOrderBook } from "@/features/trade/lib/order-book";

describe("normalizeOrderBook", () => {
  it("sorts asks low-to-high and bids high-to-low with cumulative sizes", () => {
    const book = normalizeOrderBook({
      asks: [
        { price: "101", size: "2" },
        { price: "100", size: "1.5" },
      ],
      bids: [
        { price: "99", size: "3" },
        { price: "98", size: "4" },
      ],
    });

    expect(book.asks.map((row) => [row.price, row.cumulativeSize])).toEqual([
      ["100", "1.5"],
      ["101", "3.5"],
    ]);
    expect(book.bids.map((row) => [row.price, row.cumulativeSize])).toEqual([
      ["99", "3"],
      ["98", "7"],
    ]);
    expect(book.spread).toBe("1");
  });

  it("drops malformed and non-positive levels without throwing", () => {
    const book = normalizeOrderBook({
      asks: [
        { price: "0", size: "1" },
        { price: "100", size: "bad" },
      ],
      bids: [
        { price: "99", size: "2" },
        { price: "-1", size: "1" },
      ],
    });

    expect(book.asks).toEqual([]);
    expect(book.bids).toHaveLength(1);
    expect(book.spread).toBeNull();
  });
});
