import { describe, it, expect } from "vitest";
import {
  extractPaginatedItems,
  extractPaginationTotals,
  extractEquipmentGroup,
  hasEquipmentGroup,
  findEquipmentMatchingSerial,
  formatEquipmentTelemetry,
  type RawEquipmentRecord,
} from "../equipment";

describe("equipment utilities", () => {
  it("extracts items from data, items, or direct array responses", () => {
    expect(extractPaginatedItems({ data: [{ id: 1 }] })).toEqual([{ id: 1 }]);
    expect(extractPaginatedItems({ items: [{ id: 2 }] })).toEqual([{ id: 2 }]);
    expect(extractPaginatedItems([{ id: 3 }])).toEqual([{ id: 3 }]);
    expect(extractPaginatedItems(null)).toEqual([]);
  });

  it("computes pagination totals from top-level or meta fields", () => {
    expect(
      extractPaginationTotals({ meta: { totalItems: 120, totalPages: 3 } }, 50, 50),
    ).toEqual({ total: 120, totalPages: 3 });

    expect(extractPaginationTotals({ total: 75 }, 50, 50)).toEqual({
      total: 75,
      totalPages: 2,
    });
  });

  it("detects equipment groups across polymorphic API fields", () => {
    const grouped: RawEquipmentRecord = {
      id: 10,
      equipmentGroup: { name: "Frota Norte" },
    };
    expect(extractEquipmentGroup(grouped)).toBe("Frota Norte");
    expect(hasEquipmentGroup(grouped)).toEqual({
      linked: true,
      groupName: "Frota Norte",
    });

    const ungrouped: RawEquipmentRecord = { id: 11 };
    expect(extractEquipmentGroup(ungrouped)).toBe("Sem informação");
    expect(hasEquipmentGroup(ungrouped)).toEqual({
      linked: false,
      groupName: "",
    });
  });

  it("matches equipment serial case-insensitively and falls back to single result", () => {
    const items: RawEquipmentRecord[] = [
      { id: 1, serialNumber: "SN-001" },
      { id: 2, serial: "sn-002" },
    ];
    expect(findEquipmentMatchingSerial(items, "SN-002")?.id).toBe(2);
    expect(findEquipmentMatchingSerial(items, "SN-999")).toBeNull();
    expect(
      findEquipmentMatchingSerial([{ id: 9, serialNumber: "ALT" }], "OTHER")?.id,
    ).toBe(9);
  });

  it("computes Online vs Offline telemetry based on 10-minute threshold and powerOn", () => {
    const now = Date.now();
    const tenMinsAgo = new Date(now - 10 * 60 * 1000);

    const onlineEq: RawEquipmentRecord = {
      id: 1,
      powerOn: true,
      lastUpdate: new Date(now - 2 * 60 * 1000).toISOString(),
    };
    expect(formatEquipmentTelemetry(onlineEq, tenMinsAgo)).toMatchObject({
      powerText: "Ligado",
      onlineText: "Online",
    });

    const staleEq: RawEquipmentRecord = {
      id: 2,
      powerOn: true,
      lastUpdate: new Date(now - 25 * 60 * 1000).toISOString(),
    };
    expect(formatEquipmentTelemetry(staleEq, tenMinsAgo)).toMatchObject({
      powerText: "Ligado",
      onlineText: "Offline",
    });
  });
});
