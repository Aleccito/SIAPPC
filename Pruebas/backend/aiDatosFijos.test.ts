import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { detectarDatosFijos, edadEn, lineasDatosFijos, type FichaPaciente } from "../../backend/src/services/aiDatosFijos.ts";

// Datos de ficha que responde el backend, sin el modelo. Sin base ni LLM.

describe("detectarDatosFijos", () => {
  const casos: Array<[string, string[], boolean]> = [
    // [pregunta, datos, ¿queda algo para el modelo?]
    ["edad de paciente y nombre", ["edad", "nombre"], false],
    ["banderas rojas, edad y nombre", ["edad", "nombre"], true],
    ["¿Cuántos años tiene?", ["edad"], false],
    ["¿Cómo se llama el paciente?", ["nombre"], false],
    ["¿Qué médico está a cargo de este paciente? (nombre)", ["medico", "nombre"], false],
    ["¿En qué cama está?", ["cama"], false],
    ["Tipo de sangre y sexo", ["sangre", "sexo"], false],
    ["¿Puede tomar ibuprofeno a su edad?", ["edad"], true],
    ["¿Qué banderas rojas debo vigilar?", [], true],
    ["Revisa su tratamiento médico", [], true],
    ["¿Tiene sangre oculta en heces?", [], true],
  ];
  for (const [pregunta, datos, resto] of casos) {
    it(pregunta, () => {
      const r = detectarDatosFijos(pregunta);
      assert.deepEqual(r.datos, datos);
      assert.equal(r.resto !== "", resto);
    });
  }

  it("si queda algo, el modelo recibe la pregunta entera", () => {
    assert.equal(detectarDatosFijos("banderas rojas, edad y nombre").resto, "banderas rojas, edad y nombre");
  });
});

describe("lineasDatosFijos", () => {
  const ficha: FichaPaciente = {
    nombre: "Paciente de prueba",
    nacimiento: new Date("1966-05-30T00:00:00Z"),
    sexo: "M",
    tipoSangre: null,
    medicos: [],
    cama: null,
  };
  const hoy = new Date("2026-12-02T12:00:00Z");

  it("escribe cada dato en el orden pedido", () => {
    assert.deepEqual(lineasDatosFijos(["edad", "nombre"], ficha, hoy), [
      "- **Edad:** 60 años",
      "- **Nombre:** Paciente de prueba",
    ]);
  });

  it("sin médico, cama ni sangre lo dice con calma", () => {
    const l = lineasDatosFijos(["medico", "cama", "sangre"], ficha, hoy).join("\n");
    assert.match(l, /todavía no tiene un médico asignado/);
    assert.match(l, /todavía no tiene una cama asignada/);
    assert.match(l, /no está registrado/);
  });

  it("la edad no suma el año antes del cumpleaños", () => {
    assert.equal(edadEn(new Date("1966-12-10T00:00:00Z"), hoy), 59);
    assert.equal(edadEn(new Date("1966-12-02T00:00:00Z"), hoy), 60);
  });
});
