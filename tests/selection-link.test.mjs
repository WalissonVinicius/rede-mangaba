import assert from "node:assert/strict";
import test from "node:test";
import { readSelection, selectionHash } from "../lib/selection-link.ts";

test("o fragmento preserva IDs do diretório e escapa os caracteres reservados", () => {
  const ids = ["doc-01", "6b9890fe-ffeb-46ac-b162-9dcbb3a128cf", "São José, #1 / 100%"];
  const url = new URL("http://localhost:3000/");
  url.hash = selectionHash([...ids, ids[0]]);
  assert.deepEqual(readSelection(url.hash.slice(1)), ids);
  assert.equal(url.origin, "http://localhost:3000");
  assert.deepEqual(readSelection("lista/doc-01,doc-01"), ["doc-01"]);
});

test("o leitor distingue outras rotas de seleções vazias, inválidas ou grandes demais", () => {
  for (const other of ["", "salvos", "perfil/doc-01"]) assert.equal(readSelection(other), null);
  for (const invalid of [selectionHash([]), "lista/doc-01,,doc-02", "lista/%ZZ", "lista/" + "x".repeat(8000)]) {
    assert.deepEqual(readSelection(invalid), []);
  }
  assert.equal(selectionHash(["á".repeat(1500)]), null);
  assert.equal(selectionHash([""]), null);
  assert.equal(selectionHash(["\uD800"]), null);
});
