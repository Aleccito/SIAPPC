// La nota SOAP se escribe y se lee como un solo texto corrido. La tabla sigue
// teniendo sus cuatro columnas: las notas nuevas guardan todo en `subjective`,
// y las viejas, escritas por secciones, se unen aquí en orden S, O, A, P y sin
// encabezados, para que todas se lean igual.
export type SoapSecciones = {
  subjective: string | null
  objective: string | null
  assessment: string | null
  plan: string | null
}

export function soapTexto(nota: SoapSecciones): string {
  return [nota.subjective, nota.objective, nota.assessment, nota.plan]
    .map((parte) => parte?.trim() ?? '')
    .filter((parte) => parte !== '')
    .join(' ')
}
