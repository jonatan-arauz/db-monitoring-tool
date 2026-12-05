# DB Monitor

Herramienta web para revisar el estado de una base de datos **SQL Server** u **Oracle**: uso de CPU y memoria en vivo, espacio por filegroup o tablespace, las consultas que más CPU consumen, el último respaldo, los objetos inválidos y las sesiones conectadas. Incluye acciones de mantenimiento (recalcular estadísticas) y un **modo demo** con datos simulados para probarla sin un servidor.

![Dashboard en modo demo](docs/img/dashboard.png)

**Stack:** React 19 + TypeScript + Tailwind CSS 4 (Vite) · Node.js + Express 5 + TypeScript · `mssql` y `oracledb` · Vitest + Supertest

## Qué muestra

| Sección | SQL Server | Oracle |
|---|---|---|
| CPU | `sys.dm_os_ring_buffers` (uso del proceso de SQL Server) | `V$SYSMETRIC` "Host CPU Utilization (%)", con `V$OSSTAT` de respaldo |
| Memoria RAM | `sys.dm_os_sys_memory` | `V$OSSTAT` |
| Espacio | Filegroups y log de la base conectada (`sys.database_files`) | Tablespaces (`DBA_DATA_FILES`, `DBA_FREE_SPACE`), medidos contra su tamaño máximo con AUTOEXTEND |
| Consultas costosas | Top 5 por CPU total en `sys.dm_exec_query_stats`, solo de la base conectada | Top 5 por CPU total en `V$SQL` |
| Último respaldo | `msdb.dbo.backupset` | `V$RMAN_BACKUP_JOB_DETAILS` |
| Objetos inválidos | Procedimientos, funciones, vistas y triggers con referencias rotas (`sys.sql_expression_dependencies`) | Objetos `INVALID` con su primer error de compilación (`DBA_OBJECTS`, `DBA_ERRORS`) |
| Conexiones | `sys.dm_exec_sessions` | `V$SESSION` |
| Mantenimiento | `sp_updatestats`, o `UPDATE STATISTICS` por tabla sin permisos de sysadmin | `DBMS_STATS.GATHER_SCHEMA_STATS` |

El CPU y la RAM se consultan cada 5 segundos y se dibujan como un registro de los últimos 5 minutos, con el umbral crítico en 85 %. Si al usuario le falta un permiso, la métrica aparece como "N/D" en lugar de un 0 engañoso.

| Conexión | Modo oscuro |
|---|---|
| ![Pantalla de conexión](docs/img/conexion.png) | ![Dashboard en modo oscuro](docs/img/dashboard-oscuro.png) |

## Arquitectura

```mermaid
flowchart LR
  UI["React SPA<br/>(Vite)"] -- "/api + x-db-token" --> API["Express API"]
  API --> CM["ConnectionManager<br/>un pool por sesión"]
  API --> F["DatabaseServiceFactory"]
  F --> S1["SQLServerService"]
  F --> S2["OracleService"]
  F --> S3["DemoService"]
  S1 --> MSSQL[("SQL Server")]
  S2 --> ORA[("Oracle")]
```

- **Strategy + Factory:** las tres implementaciones cumplen la misma interfaz `IDatabaseService`; las rutas no saben con qué motor hablan. El modo demo es solo otra estrategia.
- **Sesiones:** `POST /api/connection/connect` abre un pool propio para esa sesión y devuelve un token. Las demás rutas lo piden en el encabezado `x-db-token`. Las sesiones inactivas se cierran a los 30 minutos.
- **Validación:** los datos de conexión y el límite del Top N se validan (400 si vienen mal) y el límite viaja como parámetro de la consulta, no concatenado.
- **`DEMO_ONLY=true`:** la API rechaza conexiones a servidores reales y solo ofrece la demo. Sirve para publicar una instancia sin que se pueda usar como puente hacia otras bases.

## Cómo correrlo

Requisitos: Node.js 18 o superior y pnpm.

```bash
git clone https://github.com/MementoMoriX29/db-monitoring-tool.git
cd db-monitoring-tool

# API (puerto 3000)
cd back
pnpm install
cp .env.example .env
pnpm dev

# Frontend (puerto 5174), en otra terminal
cd front
pnpm install
pnpm dev
```

Abrí http://localhost:5174 y elegí **Abrir la demo**, o conectate a tu servidor.

### Pruebas

```bash
cd back
pnpm test
```

Las 41 pruebas usan drivers simulados, así que no necesitan una base de datos. Cubren la validación de entrada, que cada sesión tenga su propio pool, las consultas de CPU y tablespaces de Oracle, el respaldo a las vistas `ALL_`, las referencias rotas en SQL Server, el modo demo y `DEMO_ONLY`, la intercalación de nombres y las zonas horarias.

## Permisos necesarios

### Oracle

En Oracle los permisos sobre las vistas `V$` se dan a las vistas `V_$` (sobre `V$SQL` falla con ORA-02030). Como SYS:

```sql
GRANT SELECT ON v_$sysmetric TO monitor;               -- CPU
GRANT SELECT ON v_$osstat TO monitor;                  -- RAM
GRANT SELECT ON v_$sql TO monitor;                     -- Consultas costosas
GRANT SELECT ON v_$session TO monitor;                 -- Conexiones
GRANT SELECT ON v_$instance TO monitor;                -- Probar conexión
GRANT SELECT ON v_$rman_backup_job_details TO monitor; -- Último respaldo
GRANT SELECT ON dba_data_files TO monitor;             -- Tablespaces
GRANT SELECT ON dba_free_space TO monitor;
GRANT SELECT ON dba_objects TO monitor;                -- Objetos inválidos (si no, usa ALL_OBJECTS)
GRANT SELECT ON dba_errors TO monitor;
```

### SQL Server

```sql
GRANT VIEW SERVER STATE TO monitor;   -- CPU, RAM, consultas y sesiones
USE msdb;
CREATE USER monitor FOR LOGIN monitor;
GRANT SELECT ON dbo.backupset TO monitor;
-- Estadísticas: sp_updatestats exige sysadmin o ser dueño de la base; con db_owner el monitor actualiza tabla por tabla
```

## Estructura

```
back/
  src/
    config/       variables de entorno
    middleware/   validación del token de sesión
    routes/       conexión, monitoreo y mantenimiento
    services/     ConnectionManager, Factory, SQLServer, Oracle y Demo
    utils/        validación de entrada
  test/           Vitest + Supertest
front/
  src/
    components/   secciones del dashboard y gráfico de CPU/RAM
    context/      sesión y tema claro/oscuro
    hooks/        consultas periódicas a la API
    lib/          cliente de la API, tipos y formato
    pages/        conexión, dashboard
sql/              consultas de monitoreo y scripts para generar carga de prueba
docs/img/         capturas
```

## Contexto académico

Proyecto del curso **EIF402 Administración de Bases de Datos** (Universidad Nacional, Costa Rica, II ciclo 2025), desarrollado en grupo con **Mauricio Chaves**. El enunciado pedía monitorear recursos, el Top 5 de consultas costosas, auditar respaldos, recalcular estadísticas, detectar objetos inválidos y mostrarlo en un dashboard.

Esta versión 2 reorganiza el backend, corrige el cálculo de CPU en Oracle y el de espacio en SQL Server, usa un pool por sesión, agrega el modo demo, las pruebas y un frontend nuevo.

---

## English summary

**DB Monitor** is a web dashboard for SQL Server and Oracle: live CPU and RAM (5-second samples over a 5-minute strip chart), space per filegroup or tablespace, top 5 queries by CPU, last backup, invalid objects with their cause, active sessions, and a statistics update action. A Strategy/Factory backend (Express + TypeScript) hides the engine behind one interface; a third strategy serves simulated data for a demo mode, and `DEMO_ONLY=true` lets the API be published without proxying connections to real servers. 41 backend tests run without a database (`cd back && pnpm test`).

Originally built as a group project for EIF402 Database Administration (Universidad Nacional, Costa Rica, 2025) with Mauricio Chaves; version 2 is a rebuild with corrected metrics, per-session pools, demo mode, tests and a new frontend.

## Licencia

MIT. Ver [LICENSE](LICENSE).
