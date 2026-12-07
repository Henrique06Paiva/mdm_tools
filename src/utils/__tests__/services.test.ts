import { describe, it, expect } from "vitest";
import { generateNextBugCode } from "../bugsService";
import {
  generateTicketNumber,
  parseFlexibleReportDate,
} from "../incidentsService";
import { buildClonePayloads } from "../../tools/Cloner/useCloner";
import type { KnownBug } from "../../types/bugs";

describe("domain services & payload builders", () => {
  it("generates sequential yearly bug codes", () => {
    const year = new Date().getFullYear();
    const existing = [
      { bug_code: `BUG-${year}-001` },
      { bug_code: `BUG-${year}-009` },
    ] as KnownBug[];

    expect(generateNextBugCode(existing)).toBe(`BUG-${year}-010`);
    expect(generateNextBugCode([])).toBe(`BUG-${year}-001`);
  });

  it("generates date-prefixed collision-resistant incident ticket numbers", () => {
    const t1 = generateTicketNumber();
    const t2 = generateTicketNumber();
    expect(t1).toMatch(/^INC-\d{8}-[A-Z0-9]{4}$/);
    expect(t1).not.toBe(t2);
  });

  it("parses both ISO datetime-local and Brazilian DD/MM/YYYY HH:mm dates without Invalid Date", () => {
    const brIso = parseFlexibleReportDate("27/08/2026 14:30");
    const parsedBr = new Date(brIso);
    expect(Number.isNaN(parsedBr.getTime())).toBe(false);
    expect(parsedBr.getFullYear()).toBe(2026);
    expect(parsedBr.getMonth()).toBe(7); // August (0-based)
    expect(parsedBr.getDate()).toBe(27);

    const localIso = parseFlexibleReportDate("2026-09-15T10:45");
    expect(Number.isNaN(new Date(localIso).getTime())).toBe(false);
  });

  it("builds normalized PATCH and POST payloads for user cloning", () => {
    const { patchPayload, postPayload } = buildClonePayloads({
      id: 734,
      username: "  lucas.b  ",
      status: 1,
      corporationId: 7,
      profile: {
        fullName: " Lucas Bernardes ",
        email: " lucas@empresa.com ",
        phone: "92999999999",
        document: "12345678900",
        roles: [{ id: 2, name: "Operador" }, { role: { id: 4 } }],
        corporationAccesses: [
          {
            corporation: { id: 7 },
            company: { id: 12 },
            subsidiaryId: "99",
          },
        ],
      },
    });

    expect(patchPayload.status).toBe(0);
    expect(postPayload.status).toBe(1);
    expect(postPayload.username).toBe("lucas.b");
    expect(postPayload.fullName).toBe("Lucas Bernardes");
    expect(postPayload.email).toBe("lucas@empresa.com");
    expect(postPayload.roleIds).toEqual([2, 4]);
    expect(postPayload.corporationAccesses).toEqual([
      { corporationId: 7, companyId: 12, subsidiaryId: 99 },
    ]);
  });
});
