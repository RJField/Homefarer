import { describe, expect, it } from "vitest";

import { requestedItems } from "../src/chat-requests";

describe("requestedItems", () => {
  it("finds what someone asks the shopper for", () => {
    expect(requestedItems("Can you grab oat milk? And we are out of bin bags")).toEqual(["oat milk", "bin bags"]);
    expect(requestedItems("we're out of coffee")).toEqual(["coffee"]);
    expect(requestedItems("Need 2 lemons, ginger and a baguette please")).toEqual(["2 lemons", "ginger", "baguette"]);
    expect(requestedItems("strawberries")).toEqual(["strawberries"]);
    expect(requestedItems("Could you also pick up some dish soap too")).toEqual(["dish soap"]);
  });

  it("leaves out chat that isn't a request", () => {
    expect(requestedItems("Where are you?")).toEqual([]);
    expect(requestedItems("Thanks! x")).toEqual([]);
    expect(requestedItems("I think the shop closes early today because of the holiday")).toEqual([]);
    expect(requestedItems("ok")).toEqual([]);
  });

  it("names each thing once", () => {
    expect(requestedItems("milk, Milk and milk")).toEqual(["milk"]);
  });
});
