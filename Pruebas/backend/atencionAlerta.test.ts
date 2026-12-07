import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { atencionSchema, estadoTrasAtencion } from "../../backend/src/services/atencionAlerta.ts";

// Regla de la atención de una alerta (documento técnico de Ingeniería de
// Sistemas II, Tablas 1.3, 4.3 y 5.5). No toca la base: prueba la tabla de
// decisión, los valores límite de la acción y las transiciones de estado.

const valido = { clasificacion: "verdadera", accion: "Se administró oxígeno y se reevaluó" };

describe("atención de una alerta: validación del cuerpo", () => {
  it("CP-23: acción válida y sin notas se acepta, notas = null", () => {
    const r = atencionSchema.safeParse(valido);
    assert.ok(r.success);
    assert.equal(r.data.notas, null);
  });

  it("CP-26: acción de 9 caracteres se rechaza", () => {
    const r = atencionSchema.safeParse({ ...valido, accion: "123456789" });
    assert.ok(!r.success);
    assert.equal(r.error.issues[0].message, "Escriba al menos 10 caracteres");
  });

  it("CP-27: notas de 501 caracteres se rechazan", () => {
    assert.ok(!atencionSchema.safeParse({ ...valido, notas: "x".repeat(501) }).success);
  });

  it("CP-28: acción vacía o solo espacios se rechaza", () => {
    assert.ok(!atencionSchema.safeParse({ ...valido, accion: "" }).success);
    assert.ok(!atencionSchema.safeParse({ ...valido, accion: "          " }).success);
  });

  it("CP-29 y CP-30: 10 y 500 caracteres exactos se aceptan", () => {
    assert.ok(atencionSchema.safeParse({ ...valido, accion: "x".repeat(10) }).success);
    assert.ok(atencionSchema.safeParse({ ...valido, accion: "x".repeat(500) }).success);
  });

  it("CP-31: 501 caracteres se rechazan", () => {
    assert.ok(!atencionSchema.safeParse({ ...valido, accion: "x".repeat(501) }).success);
  });

  it("una clasificación fuera de las cuatro se rechaza", () => {
    assert.ok(!atencionSchema.safeParse({ ...valido, clasificacion: "otra" }).success);
  });
});

describe("atención de una alerta: transiciones de estado (Tabla 4.3)", () => {
  it("CP-23: Abierta + verdadera → Reconocida", () => {
    assert.equal(estadoTrasAtencion("abierta", "verdadera"), "reconocida");
  });

  it("CP-24: Abierta + escalada → Escalada", () => {
    assert.equal(estadoTrasAtencion("abierta", "escalada"), "escalada");
  });

  it("CP-25: Abierta + falsa alarma o artefacto → Descartada", () => {
    assert.equal(estadoTrasAtencion("abierta", "falsa_alarma"), "descartada");
    assert.equal(estadoTrasAtencion("abierta", "artefacto"), "descartada");
  });

  it("CP-36: Escalada + verdadera (servicio receptor) → Reconocida", () => {
    assert.equal(estadoTrasAtencion("escalada", "verdadera"), "reconocida");
  });

  it("CP-35: Reconocida, Resuelta, Descartada y Vencida no se pueden atender", () => {
    for (const estado of ["reconocida", "resuelta", "descartada", "vencida"] as const) {
      for (const c of ["verdadera", "falsa_alarma", "artefacto", "escalada"] as const) {
        assert.equal(estadoTrasAtencion(estado, c), null, `${estado} + ${c}`);
      }
    }
  });

  it("una Escalada no se vuelve a escalar ni se descarta", () => {
    assert.equal(estadoTrasAtencion("escalada", "escalada"), null);
    assert.equal(estadoTrasAtencion("escalada", "artefacto"), null);
  });
});
