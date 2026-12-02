// Datos de ficha que el backend responde solo, sin pasar por el modelo: nombre,
// edad, sexo, tipo de sangre, médico a cargo y cama. Pieza pura: sin base ni LLM.
//
// Por qué: una pregunta trae a veces varias cosas ("banderas rojas, edad y
// nombre") y el modelo de 4B contesta solo una, o confunde el dato (a "edad y
// nombre" respondió la edad y la lista de medicamentos). Estos datos están en la
// base tal cual: no hace falta que el modelo los lea ni los reescriba.

export type DatoFijo = "nombre" | "edad" | "sexo" | "sangre" | "medico" | "cama";

// Se comparan contra el texto en minúscula y SIN tildes. Son estrechos a
// propósito: "¿puede tomar ibuprofeno a su edad?" sí cita la edad, pero
// "tratamiento médico" no pregunta por el médico a cargo.
const PATRONES: Array<[DatoFijo, RegExp]> = [
  ["nombre", /\bnombre\b|como se llama/g],
  ["edad", /\bedad\b|cuantos anos( tiene)?|que anos tiene/g],
  ["sexo", /\bsexo\b|\bgenero\b|es (hombre|mujer|varon)/g],
  ["sangre", /tipo de sangre|grupo sanguineo|tipo sanguineo|\bsangre\b(?! (oculta|en))/g],
  ["medico", /(medico|doctor|doctora)s? (a cargo|tratante|asignad[oa]s?|responsable)|quien (lo |la )?(atiende|esta a cargo|lleva)|que (medico|doctor|doctora)( (esta|lo|la))?( a cargo| atiende| lleva)?|cual es (el|su) (medico|doctor|doctora)|(su|el) (medico|doctor|doctora)\b/g],
  ["cama", /\bcama\b|en que (sala|unidad)|donde esta (internad[oa]|ubicad[oa])?/g],
];

// Lo que queda tras quitar los datos fijos y estas palabras: si no queda nada,
// la pregunta era solo de ficha y no se consulta al modelo.
const RELLENO = new Set([
  "y", "e", "o", "u", "el", "la", "los", "las", "lo", "le", "un", "una", "de", "del", "al", "a", "en", "su", "sus",
  "mi", "me", "dame", "dime", "decime", "quiero", "saber", "cual", "cuales", "es", "son", "que", "como", "tiene",
  "tienen", "esta", "este", "esto", "paciente", "pacientes", "por", "favor", "porfa", "porfavor", "tambien", "ademas",
  "y/o", "datos", "dato", "info", "informacion", "se", "llama", "del", "con", "para", "muestrame", "indica", "indicame",
]);

export function plano(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/**
 * Qué datos fijos pide la pregunta, en el orden en que aparecen, y si además
 * pide algo más (`resto`: lo que queda para el modelo, o "" si nada).
 */
export function detectarDatosFijos(pregunta: string): { datos: DatoFijo[]; resto: string } {
  let texto = plano(pregunta);
  const encontrados: Array<[number, DatoFijo]> = [];
  for (const [dato, patron] of PATRONES) {
    let quitado = false;
    texto = texto.replace(patron, (m, ...args) => {
      const pos = args.find((a) => typeof a === "number") as number;
      if (!quitado) encontrados.push([pos, dato]);
      quitado = true;
      return " ".repeat(m.length);
    });
  }
  const datos = encontrados.sort((a, b) => a[0] - b[0]).map(([, d]) => d);
  const significativas = texto
    .split(/[^a-z0-9/]+/)
    .filter((p) => p.length > 0 && !RELLENO.has(p));
  return { datos, resto: significativas.length ? pregunta : "" };
}

export type FichaPaciente = {
  nombre: string;
  nacimiento: Date;
  sexo: "M" | "F" | "O";
  tipoSangre: string | null;
  /** Médicos asignados activos, ya con nombre. Vacío: no tiene. */
  medicos: string[];
  /** "UCI-02 (UCI)", o null si no tiene cama. */
  cama: string | null;
};

const SEXO = { M: "masculino", F: "femenino", O: "otro" } as const;

export function edadEn(nacimiento: Date, ahora: Date = new Date()): number {
  let anios = ahora.getUTCFullYear() - nacimiento.getUTCFullYear();
  const m = ahora.getUTCMonth() - nacimiento.getUTCMonth();
  if (m < 0 || (m === 0 && ahora.getUTCDate() < nacimiento.getUTCDate())) anios--;
  return anios;
}

/** Una viñeta por dato pedido, con el valor de la base. */
export function lineasDatosFijos(datos: DatoFijo[], f: FichaPaciente, ahora: Date = new Date()): string[] {
  return datos.map((d) => {
    switch (d) {
      case "nombre": return `- **Nombre:** ${f.nombre}`;
      case "edad": return `- **Edad:** ${edadEn(f.nacimiento, ahora)} años`;
      case "sexo": return `- **Sexo:** ${SEXO[f.sexo]}`;
      case "sangre": return `- **Tipo de sangre:** ${f.tipoSangre ?? "no está registrado en el expediente"}`;
      case "medico": return f.medicos.length
        ? `- **Médico a cargo:** ${f.medicos.join(", ")}`
        : "- **Médico a cargo:** este paciente todavía no tiene un médico asignado";
      case "cama": return `- **Cama:** ${f.cama ?? "todavía no tiene una cama asignada"}`;
    }
  });
}
