import { describe, expect, test } from "bun:test";
import { classWords, openViolationsOf, plainViolation, type OpenViolationsLot } from "../src/features/dossier/openviol";

describe("open HPD violations by name", () => {
  test("drops the code citation and the location tail, and calms the capitals", () => {
    expect(plainViolation("SECTION 27-2017.1 HMC: ABATE THE NUISANCE CONSISTING OF MICE IN THE ENTIRE APARTMENT LOCATED AT APT 3F, 3rd STORY, 1st APARTMENT FROM EAST AT SOUTH"))
      .toBe("Abate the nuisance consisting of mice in the entire apartment");
    expect(plainViolation("§ 27-2005 ADM CODE PROPERLY REPAIR THE BROKEN OR DEFECTIVE PLASTERED SURFACES")).toBe("Properly repair the broken or defective plastered surfaces");
    expect(plainViolation("D26-41.03 ADM CODE FILE WITH THIS DEPARTMENT A REGISTRATION STATEMENT")).toBe("File with this department a registration statement");
    expect(plainViolation(null)).toBe("No description on file");
    expect(plainViolation("  ")).toBe("No description on file");
  });
  test("rows keep their order, name where, and stop at n", () => {
    const f: OpenViolationsLot = {
      open: { C: 2, B: 5 },
      worst: [
        ["1", "C", "§ 27-2031 ADM CODE PROVIDE HOT WATER", "4B", "4", "2025-02-11", "NOV SENT OUT", true],
        ["2", "C", "LEAD PAINT", null, "2", "2024-12-01", null, null],
        ["3", "B", "REPAIR DOOR", " ", null, null, null, false],
      ],
    };
    const r = openViolationsOf(f, 2);
    expect(r.map((x) => x.id)).toEqual(["1", "2"]);
    expect(r[0]).toMatchObject({ cls: "C", text: "Provide hot water", where: "Apartment 4B", rentImpairing: true });
    expect(r[1]!.where).toBe("Floor 2");
    expect(openViolationsOf(f)[2]!.where).toBeNull();
    expect(openViolationsOf(undefined)).toEqual([]);
    expect(classWords("C")).toBe("Immediately hazardous");
  });
});
