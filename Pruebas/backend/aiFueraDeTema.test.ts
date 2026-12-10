import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { esFueraDeTema } from "../../backend/src/services/aiTemas.ts";

// Validador de preguntas al asistente: rechaza lo que no es del paciente y
// deja pasar cualquier pregunta clínica, aunque sea corta o rara.
describe("esFueraDeTema", () => {
  const fuera = [
    "Cuanto es 1+1",
    "¿cuánto es 25 * 4?",
    "2+2",
    "Cuéntame un chiste",
    "¿Quién ganó el partido de fútbol?",
    "Escribe un poema",
    "¿Cuál es la capital de Francia?",
    "hola",
    "Escribe código en Python",
    "¿Qué clima hará mañana?",
  ];
  for (const pregunta of fuera) {
    it(`rechaza: ${pregunta}`, () => assert.equal(esFueraDeTema(pregunta), true));
  }

  const clinicas = [
    "¿Cómo está el paciente?",
    "¿Última saturación?",
    "¿Qué tan grave está?",
    "Resumen para entregar el turno",
    "¿Puedo darle paracetamol?",
    "¿Cuánto es 15 mg/kg x 70 kg?",
    "¿Tiene alergias?",
    "¿Qué estudios pido?",
    "Le duele el pecho desde anoche",
    "¿En qué cama está?",
    "¿Qué le pasa?",
    "Diagnósticos diferenciales",
    "¿Hay alertas abiertas?",
  ];
  for (const pregunta of clinicas) {
    it(`acepta: ${pregunta}`, () => assert.equal(esFueraDeTema(pregunta), false));
  }

  it("con síntomas escritos nunca es fuera de tema", () => {
    assert.equal(esFueraDeTema("cuanto es 1+1", true), false);
  });
  it("una pregunta vacía no se rechaza por tema", () => {
    assert.equal(esFueraDeTema("   "), false);
  });
});
