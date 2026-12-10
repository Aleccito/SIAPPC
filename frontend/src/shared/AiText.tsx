import { Fragment } from 'react'
import type { ReactNode } from 'react'
import { Box } from '@mui/material'

// Lo poco de Markdown que escribe el asistente: **negrita** y viñetas "- ".
//
// Se arma con elementos de React y NUNCA con HTML: el texto viene de un modelo
// que lee notas clínicas escritas por personas, y pintarlo como HTML abriría la
// puerta a contenido inyectado. Lo que no se reconoce se queda como texto.

/** `**así**` → <strong>. Un `**` sin pareja se deja tal cual (mientras llega el streaming, por ejemplo). */
export function inlineMarkdown(texto: string): ReactNode {
  const partes = texto.split(/(\*\*[^*\n]+\*\*)/g)
  return partes.map((parte, i) =>
    parte.startsWith('**') && parte.endsWith('**') && parte.length > 4 ? (
      <strong key={i}>{parte.slice(2, -2)}</strong>
    ) : (
      <Fragment key={i}>{parte}</Fragment>
    ),
  )
}

/** Respuesta completa: párrafos, viñetas ("- " o "* ") y negritas. */
export function AiText({ text }: { text: string }) {
  const bloques: ReactNode[] = []
  let lista: string[] = []

  const cerrarLista = () => {
    if (lista.length === 0) return
    const items = lista
    bloques.push(
      <Box component="ul" key={`ul-${bloques.length}`} sx={{ my: 0.5, pl: 3 }}>
        {items.map((item, i) => (
          <li key={i}>{inlineMarkdown(item)}</li>
        ))}
      </Box>,
    )
    lista = []
  }

  for (const linea of text.split('\n')) {
    const viñeta = /^\s*[-*•]\s+(.*)$/.exec(linea)
    if (viñeta) {
      lista.push(viñeta[1] ?? '')
      continue
    }
    cerrarLista()
    bloques.push(
      linea.trim() === '' ? (
        <Box key={`br-${bloques.length}`} sx={{ height: '0.5em' }} />
      ) : (
        <Box component="p" key={`p-${bloques.length}`} sx={{ my: 0.25 }}>
          {inlineMarkdown(linea)}
        </Box>
      ),
    )
  }
  cerrarLista()

  return <>{bloques}</>
}
