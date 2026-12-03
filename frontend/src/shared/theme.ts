import { createTheme, responsiveFontSizes } from '@mui/material/styles'

// El azul de la marca, tomado del logo. Vive aquí y no dentro de BrandLogo para
// que el color de la interfaz y el del logo no puedan separarse: si algún día
// cambia la marca, se cambia en este renglón y arrastra botones, enlaces, el
// elemento activo del menú y el propio logo.
//
// Sobre blanco da 7:1 de contraste, así que aguanta texto pequeño encima.
// El único sitio donde hay que repetirlo a mano es public/favicon.svg, que el
// navegador pide como archivo suelto y no puede importar nada.
export const brandBlue = '#2b5c86'
// Tinte claro del mismo azul, para iconos y acentos sobre fondo oscuro.
export const brandBlueSoft = '#9dc0dd'

// Los tokens de la barra lateral van fuera de la paleta: el marco es azul marino
// oscuro y el resto de la app blanco, y un solo modo de paleta no expresa ambos.
export const sidebar = {
  bg: '#0f172a',
  text: '#e2e8f0',
  textMuted: '#94a3b8',
  activeBg: brandBlue,
  hoverBg: '#1e293b',
  border: '#1e293b',
  width: 240,
  // Plegada: solo los iconos. Suficiente para el icono y su zona de clic.
  collapsedWidth: 72,
} as const

// Curvas y tiempos de las animaciones, en un solo sitio.
//
// Esta es una interfaz de vigilancia: el movimiento se reserva para lo que
// significa algo —una cama que se descompensa, un aviso que acaba de entrar, una
// señal que sigue llegando— y se mantiene por debajo del umbral en el que
// distrae a quien está mirando cifras. Nada rebota, nada gira, nada se repite en
// pantalla salvo el barrido del trazo y el latido de una cama crítica.
//
// Las curvas de CSS de serie son demasiado flojas; estas son las variantes
// fuertes. `enter` para lo que aparece (empieza rápido: la interfaz responde
// antes de que el ojo llegue), `move` para lo que se desplaza en pantalla.
export const motion = {
  enter: 'cubic-bezier(0.23, 1, 0.32, 1)',
  move: 'cubic-bezier(0.77, 0, 0.175, 1)',
  /** Un ciclo del latido de una cama crítica. Lento a propósito. */
  pulse: '2400ms',
  /** Un barrido completo del trazo de ECG: cuatro complejos ≈ 60 lpm. */
  sweep: '4000ms',
} as const

export const theme = responsiveFontSizes(createTheme({
  palette: {
    mode: 'light',
    background: {
      // Fondo gris azulado muy suave: las tarjetas blancas se separan solas
      // y la pantalla deja de ser una hoja blanca entera.
      default: '#f1f5f9',
      paper: '#ffffff',
    },
    primary: { main: brandBlue },
    success: { main: '#16a34a' },
    warning: { main: '#d97706' },
    error: { main: '#dc2626' },
    divider: '#e4e7eb',
    text: {
      primary: '#0f172a',
      secondary: '#64748b',
    },
  },
  shape: { borderRadius: 8 },
  typography: {
    fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    h5: { fontWeight: 700, letterSpacing: '-0.01em' },
    h6: { fontWeight: 700 },
    overline: {
      fontWeight: 600,
      letterSpacing: '0.08em',
      color: '#64748b',
    },
  },
  components: {
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: { border: '1px solid #e4e7eb', backgroundImage: 'none' },
      },
    },
    MuiAppBar: {
      defaultProps: { elevation: 0, color: 'inherit' },
      styleOverrides: {
        root: { borderBottom: '1px solid #e4e7eb', backgroundColor: '#ffffff' },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          // Respuesta al presionar: el botón reconoce el clic antes de que la
          // navegación o la mutación que dispara alcance a responder.
          // Se listan los colores también: un `transition` propio reemplaza el
          // de MUI entero, y sin ellos el hover cambiaba de golpe.
          transition:
            'transform 160ms cubic-bezier(0.23, 1, 0.32, 1), background-color 150ms ease, border-color 150ms ease, color 150ms ease, box-shadow 150ms ease',
          '&:active': { transform: 'scale(0.97)' },
          '@media (prefers-reduced-motion: reduce)': {
            transition: 'background-color 150ms ease, border-color 150ms ease, color 150ms ease',
            '&:active': { transform: 'none' },
          },
        },
      },
    },
    // Foco de teclado visible en todo lo pulsable: Button, IconButton,
    // MenuItem, ListItemButton, Chip clicable...
    MuiButtonBase: {
      styleOverrides: {
        root: {
          '&.Mui-focusVisible': { outline: `2px solid ${brandBlue}`, outlineOffset: 2 },
        },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          transition: 'background-color 150ms ease',
          // Dedo en tablet: área mínima de 44 px.
          '@media (pointer: coarse)': { minWidth: 44, minHeight: 44 },
        },
      },
    },
    MuiMenuItem: {
      styleOverrides: { root: { '@media (pointer: coarse)': { minHeight: 44 } } },
    },
    // Menús y popovers flotan: sombra en vez del borde plano de Paper.
    MuiPopover: {
      defaultProps: { transitionDuration: 150 },
      styleOverrides: {
        paper: { border: 'none', boxShadow: '0 8px 24px -4px rgba(15,23,42,0.16)' },
      },
    },
    MuiMenu: { defaultProps: { transitionDuration: 150 } },
    MuiBackdrop: {
      styleOverrides: { root: { backgroundColor: 'rgba(15,23,42,0.4)' } },
    },
    MuiDialog: {
      styleOverrides: {
        paper: ({ theme }) => ({
          border: 'none',
          boxShadow: '0 24px 48px -12px rgba(15,23,42,0.25)',
          // En teléfono el diálogo ocupa la pantalla: con márgenes de 32 px el
          // formulario quedaba apretado en 360 px.
          [theme.breakpoints.down('sm')]: {
            margin: 0,
            width: '100%',
            maxWidth: '100%',
            height: '100%',
            maxHeight: '100%',
            borderRadius: 0,
          },
        }),
      },
    },
    MuiDialogActions: {
      styleOverrides: {
        root: ({ theme }) => ({
          [theme.breakpoints.down('sm')]: { flexWrap: 'wrap', gap: 8 },
        }),
      },
    },
    MuiCssBaseline: {
      styleOverrides: {
        // Las transiciones internas de MUI (Collapse, Grow, Fade) no miran
        // esta preferencia por sí solas.
        '@media (prefers-reduced-motion: reduce)': {
          '*, *::before, *::after': {
            animationDuration: '0.01ms !important',
            transitionDuration: '0.01ms !important',
          },
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: { fontWeight: 600 },
        sizeSmall: { height: 22, fontSize: 11, letterSpacing: '0.04em' },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        // En teléfono, menos relleno lateral: las columnas se partían.
        root: ({ theme }) => ({
          [theme.breakpoints.down('sm')]: { paddingLeft: 8, paddingRight: 8 },
        }),
        head: {
          fontSize: 11,
          fontWeight: 600,
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
          color: '#64748b',
          backgroundColor: '#f8fafc',
        },
      },
    },
  },
}), { factor: 2.5 })
