import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link as RouterLink, useParams } from 'react-router-dom'
import {
  Alert,
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  Tab,
  Tabs,
  Typography,
} from '@mui/material'
import { LoadingBar } from '../../../shared/LoadingBar'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import { EXPLORACION_TABS, K, formularioVacio } from '../components/exploracionFisica'
import type { ExploracionForm, Hallazgo, Region, Tecnica } from '../components/exploracionFisica'
import { SomatometriaCard } from '../components/SomatometriaCard'
import { SignosVitalesIngresoCard } from '../components/SignosVitalesIngresoCard'
import { ExploracionRegiones } from '../components/ExploracionRegiones'
import { ResumenExploracion } from '../components/ResumenExploracion'
import { listMonitoredBeds } from '../../monitoring/api/monitoringApi'
import { VitalsMonitor } from '../../monitoring/components/VitalsMonitor'
import { listReadings } from '../../sensors/api/sensorsApi'
import { getPatient } from '../../patients/api/patientsApi'
import { usePageHeader } from '../../../app/pageHeader'
import { getExploracion, saveExploracion, dtoAFormulario } from '../api/exploracionApi'
import { PatientRecordHeader } from '../components/PatientRecordHeader'
import { useLanguage } from '../../../shared/i18n/useLanguage'
import type { StringKey } from '../../../shared/i18n/dictionary'
import { listSoapNotes } from '../api/clinicalApi'
import { soapTexto } from '../soapTexto'

// Exploración Física — pestaña «Historia Clínica» del expediente del paciente.
//
// DECISIÓN: opción (b), formulario en estado local sin endpoint.
//
// `backend/prisma/schema.prisma` no tiene ninguna tabla de exploración física ni
// de somatometría (están `expediente_clinico`, `antecedente`, `diagnostico`,
// `nota_soap`… pero nada de peso, talla, Glasgow ni hallazgos por región). Se
// eligió no crear el modelo ni la migración porque hay más gente trabajando el
// esquema en paralelo y una migración añadida a la vez que las suyas obliga a
// resolver el conflicto en la base de datos, no solo en el archivo. La pantalla
// queda completa y lista para conectar en cuanto exista la ruta.
//
// PENDIENTE (lo único que falta): dos llamadas en
// `frontend/src/modules/clinical/api/clinicalApi.ts`, contra
// `GET /historia/:patientId/exploracion-fisica` y
// `PUT /historia/:patientId/exploracion-fisica`, con el cuerpo de
// `ExploracionForm`. Aquí se enchufan en `useQuery` para la carga y en una
// `useMutation` en `guardar()`.
//
// No hay datos de ejemplo en el formulario, ni siquiera los del mockup: en una
// aplicación clínica un peso o un Glasgow de relleno se lee como una medición
// real del paciente que se tiene delante.


export function ExploracionFisicaPage() {
  const { t, locale } = useLanguage()
  const { patientId = '' } = useParams()

  const [tab, setTab] = useState('history')
  const [activa, setActiva] = useState<Region>('cabezaCuello')
  const [form, setForm] = useState<ExploracionForm>(formularioVacio)

  const patient = useQuery({
    queryKey: ['patient', patientId],
    queryFn: () => getPatient(patientId),
    enabled: patientId !== '',
  })

  const exploracion = useQuery({
    queryKey: ['exploracion', patientId],
    queryFn: () => getExploracion(patientId),
    enabled: patientId !== '',
  })

  // Lo guardado llena el formulario una vez, cuando llega. No se sincroniza en
  // cada render: sobrescribiría lo que el explorador está escribiendo.
  useEffect(() => {
    if (exploracion.data) setForm(dtoAFormulario(exploracion.data))
  }, [exploracion.data])

  // Equipo a pie de cama de este paciente, para la pestaña de Monitoreo. La
  // relación paciente → dispositivo solo la resuelve `GET /monitoring/beds`,
  // que es la misma fuente que usa la central: no hay endpoint que la dé
  // directamente. Se pide solo con la pestaña abierta.
  const camas = useQuery({
    queryKey: ['monitoredBeds'],
    queryFn: () => listMonitoredBeds(),
    enabled: patientId !== '' && tab === 'monitoring',
  })

  const device = camas.data?.find((cama) => cama.patientId === patientId)?.device ?? null

  const readings = useQuery({
    queryKey: ['readings', { device, limit: 60 }],
    queryFn: () => listReadings({ device: device!, limit: 60 }),
    enabled: device !== null,
    // Telemetría en vivo, no una foto del expediente: mismo refresco que la
    // central de monitoreo.
    refetchInterval: 5000,
  })

  // Notas SOAP del paciente, solo lectura: se escriben y firman en Expediente.
  const soap = useQuery({
    queryKey: ['soapNotes', patientId],
    queryFn: () => listSoapNotes(patientId),
    enabled: patientId !== '' && tab === 'soap',
  })

  const queryClient = useQueryClient()
  const guardar = useMutation({
    mutationFn: () => saveExploracion(patientId, form),
    onSuccess: (dto) => {
      setForm(dtoAFormulario(dto))
      queryClient.invalidateQueries({ queryKey: ['exploracion', patientId] })
    },
  })

  usePageHeader(
    patient.data ? `${t(K.title)} — ${patient.data.name}` : t(K.title),
    t(K.subtitle),
  )

  function cambiarMedida(campo: 'pesoKg' | 'tallaCm' | 'perimetroCm', valor: string) {
    setForm((actual) => ({ ...actual, [campo]: valor }))
  }

  function cambiarHallazgo(region: Region, tecnica: Tecnica, hallazgo: Hallazgo) {
    setForm((actual) => ({
      ...actual,
      regiones: {
        ...actual.regiones,
        [region]: { ...actual.regiones[region], [tecnica]: hallazgo },
      },
    }))
  }

  return (
    <Stack spacing={3}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1}
        sx={{ alignItems: { sm: 'center' } }}
      >
        <Button
          component={RouterLink}
          to={patientId ? `/expediente?patientId=${encodeURIComponent(patientId)}` : '/expediente'}
          startIcon={<ArrowBackIcon />}
        >
          {t(K.back)}
        </Button>
        <Box sx={{ flexGrow: 1 }} />
      </Stack>

      <LoadingBar loading={patient.isPending && patientId !== ''} />

      {patientId === '' && <Alert severity="info">{t(K.pickPatient)}</Alert>}
      {patient.isError && <Alert severity="error">{t(K.patientError)}</Alert>}

      {patient.data && <PatientRecordHeader patient={patient.data} />}

      <Tabs
        value={tab}
        onChange={(_, next: string) => setTab(next)}
        variant="scrollable"
        scrollButtons="auto"
        sx={{ borderBottom: 1, borderColor: 'divider' }}
      >
        {EXPLORACION_TABS.map((entry) => (
          <Tab key={entry.value} value={entry.value} label={t(entry.label)} />
        ))}
      </Tabs>

      {/* De documentos todavía no hay ni tabla. */}
      {tab === 'documents' && <Alert severity="info">{t(K.tabPending)}</Alert>}

      {tab === 'soap' && patientId !== '' && (
        <Stack spacing={2}>
          <Box>
            <Button
              variant="contained"
              component={RouterLink}
              to={`/expediente?patientId=${encodeURIComponent(patientId)}`}
            >
              {t('soap.new')}
            </Button>
          </Box>
          <LoadingBar loading={soap.isPending} />
          {soap.isError && <Alert severity="error">{t('clinical.error')}</Alert>}
          {soap.data?.length === 0 && <Alert severity="info">{t('soap.empty')}</Alert>}
          {soap.data?.map((note) => (
            <Paper key={note.id} sx={{ p: 2.5 }}>
              <Stack
                direction="row"
                spacing={1}
                sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5, mb: 1 }}
              >
                <Typography variant="subtitle2" sx={{ flexGrow: 1 }}>
                  {note.authorName} · {new Date(note.at).toLocaleString(locale)}
                </Typography>
                {note.parentId && <Chip size="small" variant="outlined" label={t('soap.addendum')} />}
                <Chip
                  size="small"
                  color={note.status === 'firmada' ? 'success' : 'warning'}
                  variant={note.status === 'firmada' ? 'filled' : 'outlined'}
                  label={t(`soap.${note.status}` as StringKey)}
                />
              </Stack>
              <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
                {soapTexto(note)}
              </Typography>
            </Paper>
          ))}
        </Stack>
      )}

      {/* El resumen lee el MISMO formulario que la pestaña de captura, así que
          refleja lo que hay en pantalla aunque todavía no se haya guardado. */}
      {tab === 'summary' && <ResumenExploracion form={form} />}

      {tab === 'monitoring' &&
        (device === null ? (
          <Alert severity="info">{t('clinical.monitoring.noDevice')}</Alert>
        ) : (
          <VitalsMonitor
            bed={camas.data?.find((cama) => cama.device === device)?.bed ?? device}
            device={device}
            readings={readings.data ?? []}
          />
        ))}

      {tab === 'history' && (
        <>
          {guardar.isError && <Alert severity="error">{guardar.error.message}</Alert>}

          <Box
            sx={{
              display: 'grid',
              gap: 2,
              // La somatometría son cuatro casillas y los signos vitales una
              // sola: a lo ancho la primera se queda con la mitad mayor.
              gridTemplateColumns: { xs: '1fr', lg: '1.2fr 0.8fr' },
              alignItems: 'stretch',
            }}
          >
            <SomatometriaCard
              pesoKg={form.pesoKg}
              tallaCm={form.tallaCm}
              perimetroCm={form.perimetroCm}
              onChange={cambiarMedida}
            />
            <SignosVitalesIngresoCard
              glasgow={form.glasgow}
              onChange={(valor) => setForm((actual) => ({ ...actual, glasgow: valor }))}
            />
          </Box>

          <ExploracionRegiones
            activa={activa}
            onSelect={setActiva}
            hallazgos={form.regiones}
            onChange={cambiarHallazgo}
          />

          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button
              variant="contained"
              onClick={() => guardar.mutate()}
              disabled={patientId === '' || guardar.isPending}
            >
              {t(K.save)}
            </Button>
          </Box>
        </>
      )}
    </Stack>
  )
}
