import { test } from "node:test";
import assert from "node:assert/strict";
import { finnishNames } from "../functions/_shared/finnishNames.ts";

test("Finnish surnames get their ä and ö back, other words stay", () => {
  assert.equal(finnishNames("Mikael Pyyhtia, O. Maatta, Maki /maatta Makinen"), "Mikael Pyyhtiä, O. Määttä, Mäki /maatta Makinen");
  assert.equal(finnishNames("Adam Edstrom, Andre Burakovsky"), "Adam Edström, Andre Burakovsky");
});
