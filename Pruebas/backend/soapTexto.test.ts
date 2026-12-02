import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { soapTexto } from "../../frontend/src/modules/clinical/soapTexto.ts";

// Va en esta carpeta porque es la que recorre `npm test`, aunque la función
// sea del frontend: es lógica pura y no necesita la base.
describe("soapTexto: la nota SOAP se lee como un solo texto", () => {
  it("une una nota vieja por secciones en orden S, O, A, P y sin encabezados", () => {
    const texto = soapTexto({
      subjective: "Refiere disnea.",
      objective: "SpO2 89 %.",
      assessment: "Probable TEP.",
      plan: "Angio-TC.",
    });
    assert.equal(texto, "Refiere disnea. SpO2 89 %. Probable TEP. Angio-TC.");
  });

  it("una nota nueva, guardada solo en subjetivo, queda igual", () => {
    const texto = soapTexto({ subjective: "Todo en un párrafo.", objective: null, assessment: null, plan: null });
    assert.equal(texto, "Todo en un párrafo.");
  });

  it("salta secciones vacías o en blanco", () => {
    assert.equal(soapTexto({ subjective: "", objective: "  ", assessment: "A.", plan: null }), "A.");
  });
});
