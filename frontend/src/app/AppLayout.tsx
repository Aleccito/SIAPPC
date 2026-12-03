import { useEffect, useState } from 'react'
import { keyframes } from '@emotion/react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Avatar,
  Backdrop,
  Box,
  Collapse,
  Divider,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Toolbar,
  Typography,
} from '@mui/material'
import ExpandLessIcon from '@mui/icons-material/ExpandLess'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import LogoutIcon from '@mui/icons-material/Logout'
import MenuIcon from '@mui/icons-material/Menu'
import MenuOpenIcon from '@mui/icons-material/MenuOpen'
import { useAuth } from '../modules/auth/useAuth'
import { NotificationsBell } from '../modules/notifications/components/NotificationsBell'
import { BrandLogo } from '../shared/BrandLogo'
import { useLanguage } from '../shared/i18n/useLanguage'
import { brandBlue, sidebar } from '../shared/theme'
import { isNavGroup, modules } from '../modules/registry'
import type { AppModule, NavGroup } from '../modules/registry'
import type { StringKey } from '../shared/i18n/dictionary'
import { usePageHeaderValue } from './pageHeader'
import { PageHeaderProvider } from './PageHeaderProvider'

// El proveedor va por fuera para que la barra superior y el <Outlet/> queden
// dentro del mismo contexto: las pantallas escriben el encabezado y la barra lo
// lee. Si estuviera dentro de AppLayoutInner, ese componente no podría leer lo
// que él mismo provee.
export function AppLayout() {
  return (
    <PageHeaderProvider>
      <AppLayoutInner />
    </PageHeaderProvider>
  )
}

// El panel crece desde el botón que lo abre.
const menuIn = keyframes`
  from { opacity: 0; transform: translateY(-4px) scale(0.97); }
  to { opacity: 1; transform: none; }
`

// Alto fijo de la barra superior: el menú lateral se pega justo debajo.
const BAR_HEIGHT = 72

// Todas las rutas que aparecen en el menú, cabeceras de sección aparte.
const NAV_PATHS = modules.flatMap((entry) =>
  isNavGroup(entry) ? entry.children.map((child) => child.path) : [entry.path],
)

/** ¿Alguna otra entrada del menú cuelga de esta ruta? */
function hasNavDescendant(path: string): boolean {
  return NAV_PATHS.some((other) => other !== path && other.startsWith(`${path}/`))
}

// Una fila del menú. La usan por igual las entradas de primer nivel y las
// anidadas, para que el estado activo y el hover no se dupliquen en dos sitios
// que luego se separan.
function NavRow({
  module,
  nested = false,
  t,
}: {
  module: AppModule
  nested?: boolean
  t: (key: StringKey) => string
}) {
  return (
    <ListItemButton
      component={NavLink}
      to={module.path}
      // `end` exige coincidencia exacta. Hace falta cuando otra entrada del
      // menú cuelga de esta ruta: `/reports` es prefijo de
      // `/reports/permissions`, y sin esto "Listado" se marcaba activo a la
      // vez que "Permisos". La raíz lo lleva siempre, o quedaría activa en
      // todas las pantallas.
      //
      // No se pone a ciegas en todas: `/admin/roles` tiene que seguir activo
      // dentro de `/admin/roles/:id/permissions`, que es una ruta de detalle
      // y no una entrada del menú.
      end={module.path === '/' || hasNavDescendant(module.path)}
      sx={{
        borderRadius: 1,
        mb: 0.5,
        color: sidebar.textMuted,
        // El hover solo se aplica con ratón: en táctil el navegador lo dispara
        // al tocar y se queda pegado hasta que se toca otra cosa.
        '@media (hover: hover) and (pointer: fine)': {
          '&:hover': { bgcolor: sidebar.hoverBg, color: sidebar.text },
        },
        '&.active': {
          bgcolor: sidebar.activeBg,
          color: '#ffffff',
          '@media (hover: hover) and (pointer: fine)': {
            '&:hover': { bgcolor: sidebar.activeBg },
          },
        },
      }}
    >
      <ListItemIcon sx={{ color: 'inherit', minWidth: nested ? 30 : 36 }}>
        {/* El hijo lleva el icono más pequeño: la sangría sola no basta para
              leer la jerarquía de un vistazo. */}
        <module.icon fontSize={nested ? 'inherit' : 'small'} />
      </ListItemIcon>
      <ListItemText
        primary={t(module.label)}
        slotProps={{
          primary: { sx: { fontSize: nested ? 13 : 14, fontWeight: 600 } },
        }}
      />
    </ListItemButton>
  )
}

function AppLayoutInner() {
  const { user, logout } = useAuth()
  const { t } = useLanguage()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const header = usePageHeaderValue()

  // El menú es un panel flotante en todos los tamaños: no le quita ancho al
  // contenido. Se guarda la ruta en la que se abrió: al navegar deja de
  // coincidir y el panel se cierra solo.
  const [menuOpenAt, setMenuOpenAt] = useState<string | null>(null)
  const sidebarVisible = menuOpenAt === pathname

  function toggleSidebar() {
    setMenuOpenAt(sidebarVisible ? null : pathname)
  }

  // Escape cierra el panel, como cualquier otro menú flotante.
  useEffect(() => {
    if (!sidebarVisible) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpenAt(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sidebarVisible])

  // Menú de la cuenta: nombre, rol y cerrar sesión detrás de la inicial.
  const [userAnchor, setUserAnchor] = useState<HTMLElement | null>(null)

  // Grupos abiertos o cerrados a mano. Sin entrada aquí, un grupo se muestra
  // abierto si la pantalla actual es uno de sus hijos.
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({})

  // Entrar en una pantalla hija borra lo que se hubiera decidido a mano para su
  // grupo, con lo que vuelve a mandar la regla de "abierto si estoy dentro".
  //
  // Sin esto: cierras Reportes, pulsas "Ver historial completo" en Roles —que
  // lleva a Auditoría— y acabas en una pantalla cuyo elemento de menú está
  // escondido, sin nada marcado como activo. Cerrarlo estando dentro sigue
  // funcionando; lo que no persiste es esa decisión hasta la siguiente
  // navegación.
  useEffect(() => {
    setOpenGroups((current) => {
      const stale = Object.keys(current).filter((groupId) => {
        const group = modules.find((entry) => isNavGroup(entry) && entry.id === groupId)
        return (
          group &&
          isNavGroup(group) &&
          group.children.some((child) => pathname.startsWith(child.path))
        )
      })
      if (!stale.length) return current
      const next = { ...current }
      for (const key of stale) delete next[key]
      return next
    })
  }, [pathname])

  function isGroupOpen(group: NavGroup): boolean {
    const manual = openGroups[group.id]
    if (manual !== undefined) return manual
    return group.children.some((child) => pathname.startsWith(child.path))
  }

  function toggleGroup(group: NavGroup) {
    const next = !isGroupOpen(group)
    setOpenGroups((current) => ({ ...current, [group.id]: next }))
  }

  const visibleModules = modules.filter(
    (entry) => !entry.requiredRole || entry.requiredRole === user?.role,
  )
  // Módulo actual: la entrada del menú con la ruta más larga que encaja.
  const ActiveIcon = visibleModules
    .flatMap((entry) => (isNavGroup(entry) ? entry.children : [entry]))
    .filter((m) =>
      m.path === '/' ? pathname === '/' : pathname === m.path || pathname.startsWith(`${m.path}/`),
    )
    .reduce<AppModule | null>((best, m) => (!best || m.path.length > best.path.length ? m : best), null)
    ?.icon

  async function handleLogout() {
    setUserAnchor(null)
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: '100dvh',
        bgcolor: 'background.default',
      }}
    >
      {/* Primer elemento tabulable de la página, e invisible hasta que recibe el
          foco. Sin él, llegar al contenido con el teclado obliga a recorrer las
          quince entradas del menú EN CADA PANTALLA: el menú es idéntico en
          todas, así que se retabula lo mismo una y otra vez.
          Es un enlace de verdad y no un botón: lleva a un sitio de esta página,
          y los lectores de pantalla lo anuncian entre los enlaces de salto. */}
      <Box
        component="a"
        href="#contenido"
        sx={{
          position: 'fixed',
          top: 8,
          left: 8,
          zIndex: (theme) => theme.zIndex.tooltip,
          px: 2,
          py: 1,
          borderRadius: 1,
          bgcolor: 'primary.main',
          color: '#ffffff',
          fontWeight: 600,
          fontSize: 14,
          textDecoration: 'none',
          // Fuera de pantalla, no `display: none`: lo que está oculto del todo no
          // recibe foco y el enlace no existiría para el teclado.
          transform: 'translateY(-200%)',
          transition: 'transform 160ms cubic-bezier(0.23, 1, 0.32, 1)',
          '&:focus-visible': { transform: 'none' },
          '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
        }}
      >
        {t('layout.skipToContent')}
      </Box>

      <Toolbar
        sx={{
          // Barra de ancho completo encima del menú y del contenido.
          position: 'sticky',
          top: 0,
          zIndex: (theme) => theme.zIndex.drawer + 1,
          height: BAR_HEIGHT,
          // Azul noche del menú que se funde en el azul de marca: une la
          // barra con el panel que despliega en vez de dejarla blanca y suelta.
          background: `linear-gradient(90deg, ${sidebar.bg} 0%, ${sidebar.bg} 35%, ${brandBlue} 100%)`,
          color: '#ffffff',
          gap: { xs: 1, sm: 2 },
          '& .MuiIconButton-root': { color: 'inherit' },
        }}
      >
        {/* El encabezado de la pantalla vive aquí y en ningún otro sitio: lo
            pone cada página con usePageHeader(). Antes la barra mostraba la
            etiqueta del menú y además cada pantalla abría con su propio
            título, y en seis de las nueve el texto era idéntico —«Pacientes»
            sobre «Pacientes»—. */}
        {/* Logo y nombre primero y fijos: abrir el menú no los mueve, solo
            despliega las opciones debajo. */}
        {/* Logo, nombre y botón del menú forman un solo bloque: el botón
            controla el panel que sale justo debajo de ese bloque. */}
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexShrink: 0 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <BrandLogo size={32} />
            <Typography
              variant="subtitle1"
              noWrap
              sx={{ fontWeight: 700, display: { xs: 'none', sm: 'block' } }}
            >
              {t('brand.name')}
            </Typography>
          </Stack>

          <Box
            aria-hidden
            sx={{ width: '1px', height: 28, bgcolor: 'rgba(255,255,255,0.2)', flexShrink: 0 }}
          />

          <IconButton
            onClick={toggleSidebar}
            aria-label={t('layout.toggleNav')}
            aria-expanded={sidebarVisible}
            aria-controls="app-sidebar"
            sx={{
              width: { xs: 44, md: 36 },
              height: { xs: 44, md: 36 },
              borderRadius: 1,
              bgcolor: sidebarVisible ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.1)',
              transition: 'background-color 150ms ease',
              '@media (hover: hover) and (pointer: fine)': {
                '&:hover': { bgcolor: 'rgba(255,255,255,0.25)' },
              },
              '&.Mui-focusVisible': {
                outline: 2,
                outlineColor: '#ffffff',
                outlineOffset: 2,
              },
              '& svg': {
                transition: 'transform 150ms cubic-bezier(0.23, 1, 0.32, 1)',
              },
              '&:active svg': { transform: 'scale(0.9)' },
              '@media (prefers-reduced-motion: reduce)': {
                transition: 'none',
                '& svg': { transition: 'none' },
              },
            }}
          >
            {/* El icono dice el estado: flecha hacia el panel cuando está
                abierto (cerrarlo), tres líneas cuando está cerrado. */}
            {sidebarVisible ? <MenuOpenIcon fontSize="small" /> : <MenuIcon fontSize="small" />}
          </IconButton>

          {/* Con el menú cerrado, el icono del módulo actual sigue diciendo
              dónde estás sin tener que abrirlo. */}
          {!sidebarVisible && ActiveIcon ? (
            <Box
              aria-hidden
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 28,
                height: 28,
                borderRadius: '50%',
                border: 1,
                borderColor: 'rgba(255,255,255,0.35)',
              }}
            >
              <ActiveIcon sx={{ fontSize: 16 }} />
            </Box>
          ) : null}
        </Stack>

        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography variant="h6" noWrap>
            {header.title}
          </Typography>
          {header.description && (
            <Typography variant="body2" noWrap sx={{ color: sidebar.textMuted }}>
              {header.description}
            </Typography>
          )}
        </Box>

        <NotificationsBell />

        {/* La cuenta cabe en un solo botón: su inicial. Nombre, rol y cerrar
            sesión aparecen al pulsarlo. */}
        <IconButton
          onClick={(event) => setUserAnchor(event.currentTarget)}
          aria-label={t('layout.account')}
          aria-haspopup="menu"
          aria-expanded={Boolean(userAnchor)}
          sx={{ p: 0.5, flexShrink: 0 }}
        >
          <Avatar
            sx={{
              width: 34,
              height: 34,
              fontSize: 14,
              fontWeight: 700,
              bgcolor: '#ffffff',
              color: sidebar.bg,
            }}
          >
            {user?.name.charAt(0)}
          </Avatar>
        </IconButton>
        <Menu
          anchorEl={userAnchor}
          open={Boolean(userAnchor)}
          onClose={() => setUserAnchor(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          slotProps={{ paper: { sx: { mt: 1, minWidth: 220 } } }}
        >
          <Box sx={{ px: 2, py: 1.5 }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {user?.name}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {user?.roleLabel}
            </Typography>
          </Box>
          <Divider />
          <MenuItem onClick={handleLogout} sx={{ mt: 0.5 }}>
            <ListItemIcon>
              <LogoutIcon fontSize="small" />
            </ListItemIcon>
            {t('action.signOut')}
          </MenuItem>
        </Menu>
      </Toolbar>

      <Box sx={{ display: 'flex', flexGrow: 1 }}>
        {/* Columna normal del flex, no un <Drawer>. El papel del Drawer es
            `position: fixed` y MUI le fija el ancho por dentro: plegarlo exigía
            pelear con esa anchura desde fuera y el resultado era una barra que
            ocultaba el texto pero no se encogía. Aquí el ancho es una propiedad
            de esta caja y nada más lo toca.
            `position: sticky` + la altura bajo la barra conservan lo único que aportaba
            el Drawer: que la barra se quede fija mientras el contenido baja. */}
        {sidebarVisible && (
          <Backdrop
            open
            onClick={() => setMenuOpenAt(null)}
            sx={{ zIndex: (theme) => theme.zIndex.drawer - 1, bgcolor: 'rgba(15,23,42,0.25)' }}
          />
        )}
        <Box
          component="aside"
          style={{ width: sidebar.width }}
          sx={{
            position: 'fixed',
            top: BAR_HEIGHT + 8,
            left: 'calc(8px + env(safe-area-inset-left))',
            zIndex: (theme) => theme.zIndex.drawer,
            maxWidth: 'calc(100vw - 16px)',
            maxHeight: `calc(100dvh - ${BAR_HEIGHT + 16}px)`,
            // Oculto con `display: none`: así tampoco recibe el foco del teclado.
            display: sidebarVisible ? 'flex' : 'none',
            flexDirection: 'column',
            bgcolor: sidebar.bg,
            color: sidebar.text,
            borderRadius: 1.5,
            py: 1,
            boxShadow: '0 16px 40px -8px rgba(15,23,42,0.45)',
            transformOrigin: 'top left',
            animation: `${menuIn} 180ms cubic-bezier(0.23, 1, 0.32, 1)`,
            '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
            overflowX: 'hidden',
            overflowY: 'auto',
            // Llegar al final del menú no debe arrastrar la página de detrás: el
            // menú es una columna propia y su desplazamiento se queda en ella.
            overscrollBehavior: 'contain',
            // El menú va pegado al borde izquierdo y llega hasta abajo: en un
            // móvil con muesca o barra de gestos, las últimas entradas quedan
            // debajo del sistema sin esto.
          }}
        >
          <Box>
            <List
              id="app-sidebar"
              component="nav"
              aria-label={t('layout.mainNav')}
              sx={{ px: 1.5 }}
            >
              {visibleModules.map((entry) => {
                if (!isNavGroup(entry)) {
                  return <NavRow key={entry.path} module={entry} t={t} />
                }

                const children = entry.children.filter(
                  (child) => !child.requiredRole || child.requiredRole === user?.role,
                )

                const open = isGroupOpen(entry)
                const groupId = `nav-grupo-${entry.id}`

                return (
                  <Box key={entry.id}>
                    {/* Toda la fila es el control: no navega, solo abre y cierra.
                        Sin `component={NavLink}` queda como ButtonBase, es decir
                        role="button" y tabIndex 0, que responde a Enter y Espacio.
                        Un enlace estaría mal: no lleva a ninguna parte, y se
                        anunciaría como enlace e invitaría a abrirlo en otra
                        pestaña. */}
                    <ListItemButton
                      onClick={() => toggleGroup(entry)}
                      aria-expanded={open}
                      aria-controls={groupId}
                      sx={{
                        borderRadius: 1,
                        mb: 0.5,
                        color: sidebar.textMuted,
                        '@media (hover: hover) and (pointer: fine)': {
                          '&:hover': {
                            bgcolor: sidebar.hoverBg,
                            color: sidebar.text,
                          },
                        },
                      }}
                    >
                      <ListItemIcon sx={{ color: 'inherit', minWidth: 36 }}>
                        <entry.icon fontSize="small" />
                      </ListItemIcon>
                      <ListItemText
                        primary={t(entry.label)}
                        slotProps={{
                          primary: { sx: { fontSize: 14, fontWeight: 600 } },
                        }}
                      />
                      {open ? (
                        <ExpandLessIcon fontSize="small" />
                      ) : (
                        <ExpandMoreIcon fontSize="small" />
                      )}
                    </ListItemButton>
                    <Collapse in={open} unmountOnExit>
                      <List id={groupId} disablePadding sx={{ pl: 2.5 }}>
                        {children.map((child) => (
                          <NavRow key={child.path} module={child} nested t={t} />
                        ))}
                      </List>
                    </Collapse>
                  </Box>
                )
              })}
            </List>
          </Box>
        </Box>

        {/* El landmark principal de la aplicación, y el destino del enlace de
            salto. `scrollMarginTop` deja aire por debajo de la barra superior
            cuando el navegador salta hasta aquí. */}
        <Box
          component="main"
          id="contenido"
          aria-label={t('layout.mainContent')}
          sx={{
            flexGrow: 1,
            minWidth: 0,
            p: { xs: 2, md: 3 },
            scrollMarginTop: BAR_HEIGHT + 16,
            pr: {
              xs: 'calc(16px + env(safe-area-inset-right))',
              md: 'calc(24px + env(safe-area-inset-right))',
            },
            pb: {
              xs: 'calc(16px + env(safe-area-inset-bottom))',
              md: 'calc(24px + env(safe-area-inset-bottom))',
            },
          }}
        >
          <Outlet />
        </Box>
      </Box>
    </Box>
  )
}
