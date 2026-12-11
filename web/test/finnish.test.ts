import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "../functions/_shared/xh/compare.ts";
import { finnishNames, likeName } from "../functions/_shared/finnishNames.ts";

test("Finnish surnames get their ä and ö back, other words stay", () => {
  assert.equal(finnishNames("Mikael Pyyhtia, O. Maatta, Maki /maatta Makinen"), "Mikael Pyyhtiä, O. Määttä, Mäki /maatta Makinen");
  assert.equal(finnishNames("Adam Edstrom, Andre Burakovsky"), "Adam Edström, Andre Burakovsky");
  assert.equal(finnishNames("Mads Sogaard"), "Mads Søgaard");
  assert.equal(resolve("Mads Søgaard", [{ id: "1", name: "Mads Sogaard", label: "" }]), "1");
  assert.equal(likeName("Määttä%"), "%M__tt_%");
  assert.equal(finnishNames("Tom Kuhnhackl"), "Tom Kühnhackl");
  assert.equal(likeName("Kühn"), "%K_hn%");
});
