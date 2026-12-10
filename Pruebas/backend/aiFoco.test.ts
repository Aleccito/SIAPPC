import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { detectarTipo, tiposMencionados, type TipoPregunta } from "../../backend/src/services/aiTemas.ts";

// Una pregunta nombra varias cosas y pide una: decide lo que se pide (el foco),
// y el resto solo suma contexto.
describe("detectarTipo: el foco de la pregunta gana a lo que solo se nombra", () => {
  const casos: [string, TipoPregunta][] = [
    ["De las banderas rojas del paciente ¿qué medicamentos pueden servir dada su historia médica?", "opciones"],
    ["Con estas alertas, ¿qué medicamentos le darías?", "opciones"],
    ["Para el turno, ¿qué medicamentos conviene ajustar?", "opciones"],
    ["Dada su evolución, ¿qué estudios debería pedir?", "estudios"],
    ["Con su gravedad actual, ¿qué exámenes solicito?", "estudios"],
    ["De sus antecedentes y signos de alarma, ¿qué diagnósticos podrían explicarlo?", "diferenciales"],
    ["Con estos medicamentos, ¿qué banderas rojas debería vigilar?", "banderas"],
    ["Por su pronóstico, ¿qué manejo recomiendas?", "manejo"],
    ["¿Qué tratamiento le puedo indicar?", "manejo"],
    // Sin pedir una recomendación no hay foco: se lee el dato.
    ["¿Qué medicamentos tiene indicados?", "dato"],
    ["¿Qué banderas rojas vigilar?", "banderas"],
    ["¿Puedo darle tramadol?", "farmaco"],
  ];
  for (const [pregunta, tipo] of casos) {
    it(`${pregunta} → ${tipo}`, () => assert.equal(detectarTipo(pregunta), tipo));
  }
});

describe("tiposMencionados: lo que se nombra también entra al contexto", () => {
  it("banderas + medicamentos", () => {
    const tipos = tiposMencionados("De las banderas rojas ¿qué medicamentos pueden servir?");
    assert.ok(tipos.includes("opciones"));
    assert.ok(tipos.includes("banderas"));
  });
  it("evolución + estudios", () => {
    const tipos = tiposMencionados("Según su evolución ¿qué estudios pido?");
    assert.ok(tipos.includes("estudios"));
    assert.ok(tipos.includes("evolucion"));
  });
});
