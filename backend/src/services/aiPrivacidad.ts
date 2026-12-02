// Privacidad hacia el modelo. Pieza pura: sin base ni LLM.
//
// Regla: al modelo no le llega nada que identifique a una persona. Del
// paciente va la edad, el sexo y lo clínico; nunca el nombre, la cédula, la
// fecha de nacimiento ni el contacto. Del personal tampoco va el nombre. Esos
// datos los muestra el backend en pantalla (services/aiDatosFijos.ts), no la IA.
//
// Lo estructurado se arma ya sin nombres (lib/clinicalAi.ts, routes/ai.ts). Esto
// cubre el texto libre que escribe el personal (motivo, notas, evoluciones) y la
// propia pregunta, donde un nombre puede aparecer escrito a mano.

export const MARCA_PACIENTE = "[paciente]";
export const MARCA_PERSONA = "[persona]";

// Partículas de nombres compuestos ("de la Cruz"): solas no identifican a nadie.
const PARTICULAS = new Set(["de", "del", "la", "las", "los", "y", "san", "santa", "da", "do", "dos", "van", "von"]);

const VARIANTES: Record<string, string> = {
  a: "[aáàäâ]", e: "[eéèëê]", i: "[iíìïî]", o: "[oóòöô]", u: "[uúùüû]", n: "[nñ]", c: "[cç]",
};

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Patrón que encuentra la palabra con o sin tildes, en cualquier caso. */
function patronPalabra(palabra: string): string {
  const base = palabra.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return [...base].map((ch) => VARIANTES[ch] ?? escapar(ch)).join("");
}

/** Las palabras de un nombre que sirven para reconocerlo (3 letras o más, sin partículas). */
function palabrasDe(nombre: string): string[] {
  return nombre
    .split(/[\s,.;:()"'-]+/)
    .filter((p) => p.length >= 3 && !PARTICULAS.has(p.toLowerCase()));
}

/**
 * Cambia por una marca cada aparición del nombre (completo o por partes) del
 * paciente y del personal. Una palabra suelta solo se marca como palabra
 * entera: "Cruz" no toca "cruzado".
 */
export function anonimizar(texto: string, paciente: string[], personas: string[] = []): string {
  let out = texto;
  const reemplazar = (nombres: string[], marca: string) => {
    // Primero los nombres completos y las palabras más largas: así "Lasso Mejía"
    // queda como una sola marca y no como dos.
    const piezas = [...new Set(nombres.flatMap((n) => [n.trim(), ...palabrasDe(n)]).filter(Boolean))]
      .sort((a, b) => b.length - a.length);
    for (const pieza of piezas) {
      const partes = pieza.split(/\s+/).map(patronPalabra).join("\\s+");
      out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${partes}(?![\\p{L}\\p{N}])`, "giu"), marca);
    }
  };
  reemplazar(paciente, MARCA_PACIENTE);
  reemplazar(personas, MARCA_PERSONA);
  // "[paciente] [paciente]" (nombre y apellido marcados por separado) es una sola persona.
  return out.replace(/\[paciente\](\s+\[paciente\])+/g, MARCA_PACIENTE).replace(/\[persona\](\s+\[persona\])+/g, MARCA_PERSONA);
}

/** Cédula o número de documento escrito a mano en el texto libre. */
const DOCUMENTO = /\b(?:\d[\d-]{5,}\d|[A-Z]{1,4}-\d{3,}(?:-\d+)*)\b/g;

/** Anonimiza nombres y, además, borra lo que parezca un número de documento. */
export function anonimizarTodo(texto: string, paciente: string[], personas: string[] = []): string {
  // Las fechas (2026-11-22) se parecen a un documento: se dejan.
  return anonimizar(texto, paciente, personas)
    .replace(DOCUMENTO, (m) => (/^\d{4}-\d{2}-\d{2}$/.test(m) ? m : "[documento]"));
}
