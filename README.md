# ATHEA

**Inteligencia clínica para tu hospital.**

ATHEA reúne en una sola aplicación los signos vitales que publican los monitores
a pie de cama, las alertas que disparan, el expediente del paciente y un
asistente de IA que corre en un modelo propio. La usan médicos, enfermería,
admisión y administración, y cada rol ve lo que le toca.

| Sigla | Qué cubre en el sistema |
|---|---|
| **A**tención | Pacientes, camas, ingresos, egresos, citas y atención de alertas |
| **T**ecnología | Monitores y sensores por MQTT, ondas y alertas en vivo, asistente de IA |
| **H**istoria clínica | Expediente, antecedentes, exploración física y notas SOAP con firma |
| **E**nfermería | Ronda en tablet, central de monitoreo, observaciones y alertas |
| **A**nálisis | Agregados por hora y día, informes en CSV, Power BI y simulación |

> **Los identificadores técnicos usan el prefijo `siappc`** y no hay que
> renombrarlos: bases de datos, tópicos MQTT, contenedores, claves de Redis,
> variables `SIAPPC_*`, el paquete de Python y los archivos de Postman. Cambiar
> uno solo corta la comunicación con los monitores o deja atrás los datos.

## Contenido

- [Qué hace](#qué-hace)
- [Cómo está armado](#cómo-está-armado)
- [Levantar el proyecto](#levantar-el-proyecto)
- [Comandos](#comandos)
- [Asistente clínico (IA)](#asistente-clínico-ia)
- [Cambios de esquema](#cambios-de-esquema)
- [Datos de prueba](#datos-de-prueba)
- [IoT](#iot)
- [Simulación](#simulación)
- [Power BI](#power-bi)
- [Pruebas y CI](#pruebas-y-ci)
- [Errores comunes](#errores-comunes)
- [Más documentación](#más-documentación)

## Qué hace

- **Pacientes y admisión**: registro de pacientes, camas, ingresos, egresos y
  agenda de citas.
- **Monitoreo**: central con el mapa de camas, ronda para tablet, detalle por
  cama y onda de ECG en vivo.
- **Alertas**: se abren solas al salirse una lectura de rango y llegan al
  instante por Server-Sent Events. Al atenderlas se clasifican (verdadera, falsa
  alarma, artefacto o escalada) y las que pasan 30 minutos sin avisos nuevos
  vencen.
- **Expediente clínico**: historia por categorías, antecedentes, exploración
  física, notas SOAP con firma y adenda, y búsqueda global.
- **Asistente de IA**: responde al médico sobre un paciente y propone hipótesis.
  Ver [Asistente clínico (IA)](#asistente-clínico-ia).
- **Reportes**: bitácora del ETL e informe de actividad clínica en CSV, listo
  para Excel.
- **Administración**: usuarios, roles, matriz de permisos por módulo y bitácora
  de auditoría.
- **Multi-hospital**: cada sesión trabaja acotada a su hospital.

**Límites conocidos**

- No hay recuperación de contraseña: la restablece el administrador.
- `/dashboard/devices` todavía no filtra por hospital.
- Enfermería lee las notas SOAP y escribe observaciones, pero no hay notas de
  enfermería propias ni registro de administración de medicamentos.

## Cómo está armado

```
Raspberry / monitores ──MQTT+TLS──▶ Mosquitto ──▶ Backend ──▶ MariaDB ◀── ETL (cada hora)
                                                   │  │                ◀── Power BI
                                  Redis ◀──────────┘  └──▶ Modelo de IA
                                                   ▲
                     Navegador ──▶ nginx ──/api/───┘
```

| Carpeta | Qué es |
|---|---|
| [`backend/`](backend/README.md) | API Fastify, esquema de MariaDB, ingesta MQTT y [ETL](backend/etl/README.md) |
| [`frontend/`](frontend/README.md) | Aplicación principal, React + MUI |
| [`prototipo/`](prototipo/README.md) | Interfaz nueva del módulo médico, React + Tailwind. Usa el mismo backend y la meta es que reemplace a `frontend/` |
| [`iot/`](iot/README.md) | Programas de la Raspberry Pi; corren fuera de Compose |
| [`simulation/`](simulation/README.md) | Simulador de eventos discretos, gemelo del modelo de FlexSim |
| `infra/` | Configuración del broker MQTT y generación de certificados |
| [`Pruebas/`](Pruebas/README.md) | Suite automatizada, Postman y JMeter |
| [`tools/`](tools/telemetria-demo/LEEME.md) | Publicador de telemetría de demostración |

| Pieza | Versión | Dónde se fija |
|---|---|---|
| MariaDB · Mosquitto · Redis | 11.4 · 2 · 7 | `docker-compose.yml` |
| Node · nginx | 24 · 1.29 | los `Dockerfile` |
| Fastify · Prisma | 5 · 7 | `backend/package.json` |
| React · React Router · MUI · Vite | 19 · 7 · 9 · 8 | `frontend/package.json` |
| TypeScript | 6 | `backend/` y `frontend/` |

El backend no tiene paso de build: Node corre los `.ts` directamente.

## Levantar el proyecto

Docker es la **única** forma soportada. No hace falta instalar Node, npm ni
MariaDB para correrlo.

### 1. Requisitos

Docker Desktop (o Docker Engine) con Compose v2, y `openssl` para los
certificados. En Windows, Git Bash ya lo trae.

### 2. El archivo `.env` de la raíz

Lo entrega **Ing.Adrian**, dueño del proyecto, y va junto a
`docker-compose.yml`. No está en el repositorio ni se puede reconstruir a partir
de él: [`.env.example`](.env.example) documenta qué variables existen, con
valores de relleno. Está en `.gitignore`; sus valores no se commitean ni se
copian a un issue o al chat del equipo.

Estas tienen valor por defecto y casi nunca se tocan:

| Variable | Por defecto | Qué hace |
|---|---|---|
| `RATE_LIMIT_MAX` | `100` | Peticiones por minuto y por IP. Solo se sube para medir con JMeter |
| `ETL_RETENCION_DIAS` | `0` | Días de lecturas crudas que se conservan. **`0` = no se borra nada**; la poda destruye datos y se enciende a mano |
| `LLM_URL` | Docker Model Runner | API del modelo, compatible con OpenAI |
| `LLM_MODEL` | MedGemma 4B `Q4_K_M` | Id del modelo |
| `LLM_TIMEOUT_SECONDS` | `300` | Espera máxima por consulta al modelo |
| `AI_AUTO_COOLDOWN_SECONDS` | `300` | Espera entre dos análisis automáticos del mismo paciente |
| `AI_AUTO_TTL_SECONDS` | `900` | Cuánto vive el último análisis en Redis |

### 3. Generar los certificados del broker

El broker MQTT solo acepta TLS y sin certificado no arranca. Se corre una vez,
en Windows desde **Git Bash**:

```bash
sh infra/mosquitto/gen-certs.sh
```

Quedan en `infra/mosquitto/certs/`, fuera de git. Si la Raspberry va a entrar por
la IP de la red, esa IP tiene que ir dentro del certificado:

```bash
MQTT_EXTRA_SANS="IP:192.168.1.50" sh infra/mosquitto/gen-certs.sh
```

Son de desarrollo: en producción va un certificado de una CA real.

### 4. Arrancar

```bash
docker compose up -d --build
```

| Servicio | Dónde | Notas |
|---|---|---|
| Aplicación | http://localhost:8080 | nginx; reenvía `/api/` al backend |
| Backend | http://localhost:3001 | `/health` responde `{"status":"ok"}` |
| MariaDB | `localhost:3306` | Para un cliente de base de datos |
| Mosquitto | `mqtts://localhost:8883` | Solo TLS y con usuario; no existe el 1883 |
| Redis | sin puerto | Caché, sesiones y límite de peticiones |
| ETL | sin puerto | Agrega cada hora, al minuto `:05` |

Los puertos salen del `.env`. El primer arranque tarda: MariaDB crea el esquema y
los datos iniciales, y cada servicio espera a que el anterior esté sano.

**Si tu base ya existía**, después de traer cambios hay que aplicar las
migraciones; no se aplican solas. Ver [Cambios de esquema](#cambios-de-esquema).

Perfiles opcionales:

```bash
docker compose --profile prototipo up -d --build   # prototipo en :8082
docker compose --profile sim up -d adminer         # cliente SQL en :8081
```

### 5. Entrar

El seed crea una cuenta por rol, porque **cada rol ve una aplicación distinta**:

| Correo | Contraseña | Qué puede hacer |
|---|---|---|
| `medico@institucion.org` | `Medico12345` | Edita el expediente, escribe y firma notas SOAP, consulta la IA |
| `enfermero@institucion.org` | `Enfermero12345` | Monitorea, atiende alertas, anota observaciones, cambia el estado de las camas |
| `administrativo@institucion.org` | `Admin0perativo12345` | Camas, ingresos, egresos y citas |
| `admin@institucion.org` | `Admin12345` | Usuarios, roles y bitácora |

El acceso lo decide la matriz `rol_permiso`, no el código. El administrador tiene
solo lectura sobre lo clínico a propósito: una cuenta técnica no debe poder
firmar por un médico.

> **Estas contraseñas son públicas**: están en `backend/db/seed.sql`. Hay que
> cambiarlas o borrar las cuentas antes de cualquier despliegue real.

## Comandos

| Comando | Qué hace |
|---|---|
| `docker compose up -d --build` | Levanta todo. También después de cambiar código |
| `docker compose ps` | Estado de los servicios |
| `docker compose logs -f backend` | Sigue los logs del backend |
| `docker compose down` | Apaga todo y conserva los datos |
| `docker compose down -v` | Apaga todo y **borra la base** |

## Asistente clínico (IA)

Es apoyo a la decisión: no decide, no firma y no escribe en el expediente. Exige
el permiso `asistente_ia`, que el seed les da al médico y al administrador.

**Consulta manual.** El médico pregunta sobre un paciente:

1. Se rechaza lo que no trata del paciente, sin llegar al modelo.
2. El backend detecta qué se pide (un dato, fármacos, estudios, diagnósticos
   diferenciales, manejo…) y busca en MariaDB solo lo que viene al caso.
3. Ese contexto va al modelo como texto, sin nombres de personas. **El modelo no
   tiene acceso a la base de datos.**

**Análisis automático.** Cuando entra una alerta alta o crítica, el backend
encola un análisis del paciente sin frenar la ingesta. Hay uno a la vez, con
enfriamiento por paciente, y el resultado vive solo en Redis hasta que caduca.

El modelo corre fuera de Compose. Sin GPU puede tardar de varios segundos a más
de un minuto por respuesta. Si se usa un servidor externo con `LLM_URL`, los
datos clínicos viajan hasta ahí: debe estar dentro de la red del hospital.

| Archivo en `backend/src/` | Qué contiene |
|---|---|
| `routes/ai.ts` | Rutas `/ai/assist` |
| `services/aiTemas.ts` | Prompts, filtro de preguntas y tipos de respuesta |
| `services/aiAuto.ts` | Cola y análisis automático |
| `services/aiPrivacidad.ts` | Anonimización del contexto |
| `lib/clinicalAi.ts` | Cliente del modelo y contexto del paciente |

## Cambios de esquema

El único archivo que se edita a mano es `backend/prisma/schema.prisma`. Estos
comandos corren desde el host, con Node 24, `npm ci` hecho en `backend/` y un
`backend/.env` con los datos de conexión (referencia:
[`backend/.env.example`](backend/.env.example)):

```bash
cd backend
npm run migrate                            # aplica lo que otros ya migraron
npm run db:migrate -- --name descripcion   # crea y aplica una migración nueva
npm run schema:build                       # regenera db/schema.sql
```

`db/schema.sql` es generado y solo corre con el volumen vacío. Lo que Prisma no
expresa (vistas, procedimientos, `CHECK`) va en `db/extra.sql` **y además** en una
migración, o las bases existentes nunca lo reciben. El detalle está en
[backend/README.md](backend/README.md#base-de-datos).

## Datos de prueba

`backend/db/seed-demo.sql` carga 18 pacientes ficticios con expediente, camas,
monitores, lecturas y alertas. Se aplica una sola vez, sobre la base ya creada:

```bash
set -a && . ./.env && set +a
docker compose exec -T mariadb mariadb -uroot -p"$DB_ROOT_PASSWORD" \
  --default-character-set=utf8mb4 "$DB_NAME" < backend/db/seed-demo.sql
```

Las lecturas son relativas al momento de aplicarlo, así que envejecen: pasada
media hora sin avisos nuevos, las alertas abiertas vencen. Las alertas sembradas
no disparan la IA; solo las que entran por MQTT.

## IoT

La Raspberry Pi publica por MQTT y no forma parte de Compose. Necesita dos cosas:
las credenciales `MQTT_USER`/`MQTT_PASSWORD` del `.env` y una copia de
`infra/mosquitto/certs/ca.crt` para comprobar que habla con el broker verdadero.
Ver [iot/README.md](iot/README.md) y [docs/IOT-MONITOR.md](docs/IOT-MONITOR.md).

Si el broker se cae, el backend sigue respondiendo y reintenta la conexión; nunca
pasa a texto plano.

## Simulación

`simulation/` replica en Python el Process Flow de FlexSim para el paciente
politraumatizado con triaje rojo. Sirve para verificar ese modelo y barrer
escenarios. Corre por lotes y escribe en su propia base, `siappc_sim`:

```bash
docker compose --profile sim run --rm sim escenarios --replicas 30
```

Paso a paso: [simulation/GUIA_DE_USO.md](simulation/GUIA_DE_USO.md).

## Power BI

Se conecta directo a MariaDB, con dos informes que **no deben mezclarse**:

- **Clínico**, base `siappc`: usa la vista `v_dim_paciente`, que no expone nombre,
  cédula ni contacto. Ver [backend/etl/README.md](backend/etl/README.md).
- **Simulación**, base `siappc_sim`: son datos sintéticos. Ver
  [simulation/README.md](simulation/README.md).

## Pruebas y CI

Con el stack arriba y `backend/.env.test` creado a partir de
[su ejemplo](backend/.env.test.example):

```bash
docker compose -f docker-compose.yml -f docker-compose.test.yml up -d
(cd backend  && npm run typecheck && npm test)
(cd frontend && npm run lint && npm run build)
(cd Pruebas  && npm run test:postman)
```

La suite del backend usa una base aparte, `siappc_test`, que borra y recrea en
cada corrida. JMeter se ejecuta a mano: ver [Pruebas/README.md](Pruebas/README.md).

GitHub Actions corre en cada pull request y en cada push a `dev` o `main`:

| Job | Qué comprueba |
|---|---|
| `backend` | Tipos, pruebas, y que `schema.sql` y las migraciones coincidan con `schema.prisma` |
| `frontend` | Lint y build |
| `postman` | La colección contra la API levantada |
| `imagenes` | Que las imágenes de Docker construyan |
| `seguridad` | Que no haya secretos versionados, y las dependencias de producción |

Todo cambio nace de `dev` y vuelve por pull request: ver
[BRANCHING.md](BRANCHING.md).

## Errores comunes

**`variable is not set` al arrancar, o el login falla con todo arriba.** Falta el
`.env` de la raíz y la base pudo crearse con credenciales vacías. Pon el `.env`
correcto y empieza de cero con `docker compose down -v`, que **borra la base**.
`backend/.env` no sirve para esto: Compose solo lee el de la raíz.

**El backend se apaga al arrancar.** Falta una variable obligatoria
(`JWT_SECRET`, `ALLOWED_ORIGINS`, `MQTT_CA_FILE`…). `docker compose logs backend`
dice cuál.

**`Data truncated for column …` o `Unknown column …` en el backend.** La base es
anterior al código: aplica las [migraciones](#cambios-de-esquema).

**Todo responde 429.** Es el límite: 100 peticiones por minuto, y 5 intentos de
login cada 15 minutos. El contador vive en Redis, así que reiniciar el backend no
lo borra. Espera la ventana; para ver los contadores:

```bash
docker compose exec redis redis-cli -a "$REDIS_PASSWORD" --no-auth-warning KEYS 'siappc-rl:*'
```

**El broker reinicia en bucle.** Mira `docker compose logs mosquitto`:

- `no such file`: faltan los certificados. Corre `gen-certs.sh` y
  `docker compose up -d mosquitto`.
- `illegal option -` o `: not found`: git convirtió `start.sh` a CRLF en Windows.
  Para recuperar solo ese archivo:

  ```bash
  git add --renormalize infra/mosquitto && rm infra/mosquitto/start.sh && git checkout infra/mosquitto/start.sh
  ```

**El backend no se conecta al broker.**

- `unable to verify the first certificate`: no comparten CA. Regenera los
  certificados y reinicia los dos.
- `does not match certificate's altnames`: falta ese nombre o IP en el
  certificado; se agrega con `MQTT_EXTRA_SANS`.
- `not authorised`: cambiaron las credenciales del `.env`. Reinicia el broker.

**`redis: error de conexión`.** El backend sigue respondiendo, pero **sin límite
de peticiones, ni siquiera en el login**. No lo dejes así: revisa
`REDIS_PASSWORD`.

**El asistente dice que no está disponible.** El backend no alcanza el modelo o
se agotó `LLM_TIMEOUT_SECONDS`. Comprueba que el servidor de `LLM_URL` responda.

**El puerto 3306 está ocupado.** Hay otro MariaDB corriendo. Apágalo o cambia
`DB_PORT`.

## Más documentación

- [docs/DESPLIEGUE-GCP.md](docs/DESPLIEGUE-GCP.md): despliegue en Google Cloud.
- [docs/PROYECTO-FUTURO.md](docs/PROYECTO-FUTURO.md): hoja de ruta.
