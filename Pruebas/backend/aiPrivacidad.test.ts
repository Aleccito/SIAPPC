import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { anonimizar, anonimizarTodo } from "../../backend/src/services/aiPrivacidad.ts";

// Al modelo no le llega nada que identifique a una persona. Sin base ni LLM.

const paciente = ["Teodoro Lasso Mejía"];
const personal = ["Ana María de la Cruz"];

describe("anonimizar", () => {
  it("cambia el nombre completo por una sola marca", () => {
    assert.equal(anonimizar("Del paciente Teodoro Lasso Mejía: edad", paciente), "Del paciente [paciente]: edad");
  });

  it("encuentra el nombre sin tildes y en otro caso", () => {
    assert.equal(anonimizar("TEODORO LASSO MEJIA refiere dolor", paciente), "[paciente] refiere dolor");
  });

  it("encuentra partes sueltas del nombre", () => {
    assert.equal(anonimizar("El Sr. Lasso refiere dolor", paciente), "El Sr. [paciente] refiere dolor");
  });

  it("marca al personal aparte del paciente", () => {
    assert.equal(
      anonimizar("Valorado por Ana María de la Cruz; Teodoro estable", paciente, personal),
      "Valorado por [persona]; [paciente] estable",
    );
  });

  it("no toca palabras que solo contienen el nombre", () => {
    assert.equal(anonimizar("Fractura de cadera, sin cruzado", paciente, ["Cruz"]), "Fractura de cadera, sin cruzado");
  });

  it("no marca partículas sueltas como 'de' o 'la'", () => {
    assert.equal(anonimizar("Dolor de la pierna", [], personal), "Dolor de la pierna");
  });

  it("sin nombres deja el texto igual", () => {
    assert.equal(anonimizar("SpO2 89 %", []), "SpO2 89 %");
  });
});

describe("anonimizarTodo", () => {
  it("borra números de documento escritos a mano", () => {
    assert.equal(anonimizarTodo("Cédula 8-123-4567, ingresa", []), "Cédula [documento], ingresa");
    assert.equal(anonimizarTodo("Ficha DEMO-0006 revisada", []), "Ficha [documento] revisada");
  });

  it("no borra fechas", () => {
    assert.equal(anonimizarTodo("Nota del 2026-11-22", []), "Nota del 2026-11-22");
  });

  it("no borra valores clínicos", () => {
    const texto = "PA 120/80, FC 110 lpm, SpO2 92 %, glucosa 140 mg/dl, Glasgow 15";
    assert.equal(anonimizarTodo(texto, paciente), texto);
  });
});
