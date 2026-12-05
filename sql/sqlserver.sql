-- Resource monitor ======================================================================================================================================
-- CPU USAGE ==============================================================
-- devuelve el cpu usado por el motor de sql server
SELECT TOP 1 
        ISNULL(SQLProcessUtilization, 0) AS cpu_usage
      FROM (
        SELECT 
          record.value('(./Record/SchedulerMonitorEvent/SystemHealth/ProcessUtilization)[1]', 'int') AS SQLProcessUtilization
        FROM (
          SELECT TOP 1 CAST(record AS XML) AS record
          FROM sys.dm_os_ring_buffers
          WHERE ring_buffer_type = N'RING_BUFFER_SCHEDULER_MONITOR'
          ORDER BY timestamp DESC
        ) AS x
      ) AS y;
GO


-- RAM USAGE ==============================================================
-- Memoria física del servidor en uso, según el sistema operativo
SELECT CAST((total_physical_memory_kb - available_physical_memory_kb) * 100.0
            / total_physical_memory_kb AS DECIMAL(5,2)) AS memory_usage
FROM sys.dm_os_sys_memory;
GO


-- Filegroup usage (disk) =================================================
-- Espacio por filegroup de la base conectada (el log aparece aparte).
-- FILEPROPERTY(..., 'SpaceUsed') solo funciona con archivos de la base actual,
-- por eso se usa sys.database_files y no sys.master_files.
-- COLLATE DATABASE_DEFAULT evita el conflicto de intercalación entre los nombres
-- del catálogo (Latin1_General_CI_AS_KS_WS) y la de la base (por ejemplo Modern_Spanish_CI_AS).
SELECT
  name,
  CAST(SUM(size_pages) * 8.0 / 1024 AS DECIMAL(12,2)) AS total_mb,
  CAST(SUM(used_pages) * 8.0 / 1024 AS DECIMAL(12,2)) AS used_mb
FROM (
  SELECT
    CASE WHEN f.type = 1 THEN N'LOG' COLLATE DATABASE_DEFAULT
         ELSE COALESCE(fg.name COLLATE DATABASE_DEFAULT, f.type_desc COLLATE DATABASE_DEFAULT)
    END AS name,
    CAST(f.size AS BIGINT) AS size_pages,
    CAST(FILEPROPERTY(f.name, 'SpaceUsed') AS BIGINT) AS used_pages
  FROM sys.database_files f
  LEFT JOIN sys.filegroups fg ON f.data_space_id = fg.data_space_id
) AS files
GROUP BY name
ORDER BY name;
GO





-- Generar carga===============================================================
-- ============================================
-- SCRIPT 1: Generar carga de CPU
-- ============================================
-- Ejecuta este script en una ventana de SQL Server Management Studio
-- o Azure Data Studio

-- Loop que consume CPU
DECLARE @i INT = 0;
DECLARE @result BIGINT = 0;

WHILE @i < 1000000
BEGIN
    SET @result = @result + POWER(@i, 2);
    SET @i = @i + 1;
END

SELECT 'CPU Test Completed' AS Status, @result AS Result;

-- ============================================
-- SCRIPT 2: Generar carga de Memoria
-- ============================================
-- Crear una tabla temporal grande
CREATE TABLE #TempLargeData (
    ID INT,
    Data NVARCHAR(MAX)
);

-- Insertar muchos datos
DECLARE @counter INT = 0;
WHILE @counter < 100000
BEGIN
    INSERT INTO #TempLargeData (ID, Data)
    VALUES (@counter, REPLICATE('X', 8000));
    SET @counter = @counter + 1;
END

SELECT COUNT(*) as TotalRows FROM #TempLargeData;

-- No borrar aún la tabla para mantener la memoria ocupada
DROP TABLE #TempLargeData;

-- ============================================
-- SCRIPT 3: Generar queries costosas
-- ============================================
-- Crear tabla de prueba
IF OBJECT_ID('dbo.TestLoad', 'U') IS NOT NULL
    DROP TABLE dbo.TestLoad;

CREATE TABLE dbo.TestLoad (
    ID INT IDENTITY(1,1) PRIMARY KEY,
    Name NVARCHAR(100),
    Value INT,
    Description NVARCHAR(MAX)
);

-- Insertar datos
INSERT INTO dbo.TestLoad (Name, Value, Description)
SELECT 
    'Name_' + CAST(number AS NVARCHAR(10)),
    ABS(CHECKSUM(NEWID())) % 1000,
    REPLICATE('Data ', 100)
FROM master..spt_values
WHERE type = 'P' AND number < 10000;

-- Query costosa 1: JOIN sin índices
SELECT t1.*, t2.*
FROM dbo.TestLoad t1
CROSS JOIN dbo.TestLoad t2
WHERE t1.Value > 500;

-- Query costosa 2: Ordenamiento de muchos datos
SELECT *
FROM dbo.TestLoad
ORDER BY Description, Name;

-- Query costosa 3: Agregaciones complejas
SELECT 
    Value,
    COUNT(*) as Count,
    AVG(LEN(Description)) as AvgLength,
    STRING_AGG(Name, ',') as Names
FROM dbo.TestLoad
GROUP BY Value
ORDER BY Count DESC;





-- =============================== TOP 5 QUERYS ==========================================================================================================
-- ============================================
-- QUERY 1: Ver TODAS las queries ordenadas por CPU
-- ============================================
SELECT TOP 20
    ROW_NUMBER() OVER (ORDER BY qs.total_worker_time DESC) as ranking,
    SUBSTRING(qt.text, (qs.statement_start_offset/2)+1,
        ((CASE qs.statement_end_offset
            WHEN -1 THEN DATALENGTH(qt.text)
            ELSE qs.statement_end_offset
        END - qs.statement_start_offset)/2)+1) AS query_text,
    qs.execution_count,
    qs.total_worker_time as total_cpu_time,
    CAST(qs.total_worker_time / qs.execution_count AS BIGINT) as avg_cpu_time,
    qs.total_elapsed_time
FROM sys.dm_exec_query_stats qs
CROSS APPLY sys.dm_exec_sql_text(qs.sql_handle) qt
WHERE qs.execution_count > 1
ORDER BY qs.total_worker_time DESC;

-- ============================================
-- QUERY 2: Comparar backend (exacta)
-- ============================================
    SELECT TOP 5
          SUBSTRING(qt.text, (qs.statement_start_offset/2)+1,
            ((CASE qs.statement_end_offset
              WHEN -1 THEN DATALENGTH(qt.text)
              ELSE qs.statement_end_offset
            END - qs.statement_start_offset)/2)+1) AS query_text,
          qs.execution_count,
          qs.total_worker_time as total_cpu_time,
          CAST(qs.total_worker_time / qs.execution_count AS BIGINT) as avg_cpu_time,
          qs.total_elapsed_time
        FROM sys.dm_exec_query_stats qs
        CROSS APPLY sys.dm_exec_sql_text(qs.sql_handle) qt
        WHERE qs.execution_count > 1
        ORDER BY qs.total_worker_time DESC;

-- Estas dos queries deben dar los MISMOS 5 registros

-- ============================================
-- QUERY 3: Ver estadísticas generales
-- ============================================
SELECT 
    COUNT(*) as total_queries,
    SUM(execution_count) as total_executions,
    SUM(total_worker_time) as total_cpu_time,
    MAX(total_worker_time) as max_cpu_time,
    MIN(total_worker_time) as min_cpu_time,
    AVG(total_worker_time) as avg_cpu_time
FROM sys.dm_exec_query_stats
WHERE execution_count > 1;

-- VERIFICACION ------------------------------------------
-- Generar queries con diferentes niveles de CPU
-- Query COSTOSA (debería estar en Top 5)

-- Opción 1: Usando sys.partitions (MÁS SIMPLE)
DECLARE @k INT = 0;
WHILE @k < 100
BEGIN
    SELECT 
        COUNT(*) as total_objects,
        SUM(p.rows) as total_rows,
        AVG(p.rows) as avg_rows
    FROM sys.partitions p
    CROSS JOIN (SELECT TOP 100 * FROM sys.objects WHERE type = 'U') o
    WHERE p.rows > 0;
    
    SET @k = @k + 1;
END

-- Opción 2: Query más costosa con JOINS
DECLARE @j INT = 0;
WHILE @j < 50
BEGIN
    SELECT 
        o.name,
        COUNT(*) as partition_count,
        SUM(p.rows) as total_rows,
        SUM(a.total_pages) * 8 as total_kb
    FROM sys.objects o
    INNER JOIN sys.indexes i ON o.object_id = i.object_id
    INNER JOIN sys.partitions p ON i.object_id = p.object_id AND i.index_id = p.index_id
    INNER JOIN sys.allocation_units a ON p.partition_id = a.container_id
    WHERE o.type = 'U'
    GROUP BY o.name
    ORDER BY total_rows DESC;
    
    SET @j = @j + 1;
END

-- Opción 3: Query SUPER COSTOSA (definitivamente en Top 5)
DECLARE @kk INT = 0;
WHILE @kk < 20
BEGIN
    SELECT 
        t1.name,
        COUNT(DISTINCT t2.object_id) as related_objects
    FROM sys.objects t1
    CROSS JOIN sys.objects t2
    CROSS JOIN sys.columns c
    WHERE t1.type = 'U' 
        AND t2.type = 'U'
        AND c.object_id = t1.object_id
    GROUP BY t1.name;
    
    SET @kk = @kk + 1;
END

-- Query MEDIANA
SELECT COUNT(*), SUM(rows)
FROM sys.partitions
WHERE rows > 0;

-- Query LIVIANA
SELECT 1;


-- =============================== TOP 5 QUERYS ==========================================================================================================
-- ============================================
-- QUERY 1: Usada en backend
-- ============================================
SELECT TOP 1
          database_name,
          CASE type
            WHEN 'D' THEN 'Full'
            WHEN 'I' THEN 'Differential'
            WHEN 'L' THEN 'Log'
          END as backup_type,
          backup_finish_date as backup_date,
          CAST(backup_size / 1024.0 / 1024.0 AS DECIMAL(10,2)) as backup_size_mb,
          'Completed' as status
        FROM msdb.dbo.backupset
        WHERE database_name = DB_NAME()
        ORDER BY backup_finish_date DESC;


SELECT TOP 1
        CASE type
          WHEN 'D' THEN 'Full'
          WHEN 'I' THEN 'Differential'
          WHEN 'L' THEN 'Log'
          ELSE 'Other'
        END AS backup_type,
        backup_start_date AS start_time,
        backup_finish_date AS end_time,
        CAST(backup_size / 1024.0 / 1024.0 AS DECIMAL(10,2)) AS backup_size_mb,
        CASE
          WHEN backup_finish_date IS NOT NULL THEN 'COMPLETED'
          ELSE 'FAILED'
        END AS status
      FROM msdb.dbo.backupset
      WHERE database_name = DB_NAME()
      ORDER BY backup_finish_date DESC;

-- backup completo 
BACKUP DATABASE master
TO DISK = 'scipts/admiBD/proyecto/backupsSQLServer/
FULL_01.bak'
WITH INIT, 
     FORMAT, 
     NAME = 'FULL_TEST_01',
     STATS = 10;

-- backup diferencial (incremental)
BACKUP DATABASE UniversidadDB
TO DISK = 'scipts/admiBD/proyecto/backupsSQLServer/DIFF_01.bak'
WITH DIFFERENTIAL,
     INIT,
     NAME = 'INCR_TEST_02',
     STATS = 10;

-- backup de logs
BACKUP LOG UniversidadDB
TO DISK = 'scipts/admiBD/proyecto/backupsSQLServer/LOG_01.trn'
WITH INIT,
     NAME = 'LOG_BACKUP_01',
     STATS = 10;


-- =============================== Mantenimiento  =========================================================================================================
-- Query del backend: objetos con referencias a objetos que no existen.
-- Las referencias sin esquema (SELECT * FROM Tabla) quedan con referenced_id NULL
-- aunque la tabla exista; se resuelven con OBJECT_ID() para no marcarlas como rotas.
SELECT DISTINCT
  OBJECT_SCHEMA_NAME(d.referencing_id) AS owner,
  OBJECT_SCHEMA_NAME(d.referencing_id) + '.' + OBJECT_NAME(d.referencing_id) AS object_name,
  o.type_desc AS object_type,
  COALESCE(d.referenced_schema_name + '.', '') + d.referenced_entity_name AS missing_object
FROM sys.sql_expression_dependencies d
JOIN sys.objects o ON o.object_id = d.referencing_id
WHERE o.is_ms_shipped = 0
  AND o.type IN ('P', 'FN', 'IF', 'TF', 'V', 'TR')
  AND d.referenced_class = 1
  AND d.referenced_server_name IS NULL
  AND d.referenced_database_name IS NULL
  AND d.referenced_id IS NULL
  AND OBJECT_ID(QUOTENAME(COALESCE(d.referenced_schema_name, OBJECT_SCHEMA_NAME(d.referencing_id)))
                + '.' + QUOTENAME(d.referenced_entity_name)) IS NULL
  AND (d.referenced_schema_name IS NOT NULL
       OR OBJECT_ID('dbo.' + QUOTENAME(d.referenced_entity_name)) IS NULL)
ORDER BY object_type, object_name;



-- Limpiar objetos previos
DROP VIEW IF EXISTS v_empleados_alto_salario;
DROP PROCEDURE IF EXISTS sp_actualizar_salario;
DROP FUNCTION IF EXISTS dbo.fn_salario_promedio;
DROP TABLE IF EXISTS test_empleados;
GO

-- Crear tabla base
CREATE TABLE test_empleados (
    id INT PRIMARY KEY,
    nombre NVARCHAR(100),
    salario DECIMAL(10,2)
);

-- Crear función
CREATE FUNCTION dbo.fn_salario_promedio()
RETURNS DECIMAL(10,2)
AS
BEGIN
    DECLARE @promedio DECIMAL(10,2);
    SELECT @promedio = AVG(salario) FROM test_empleados;
    RETURN @promedio;
END;
GO

-- Crear procedimiento
CREATE PROCEDURE sp_actualizar_salario
    @id INT,
    @nuevo_salario DECIMAL(10,2)
AS
BEGIN
    UPDATE test_empleados 
    SET salario = @nuevo_salario 
    WHERE id = @id;
END;
GO

-- Crear vista
CREATE VIEW v_empleados_alto_salario AS
SELECT * FROM test_empleados WHERE salario > 50000;
GO

-- Verificar que existen
SELECT 
    name,
    type_desc,
    create_date
FROM sys.objects
WHERE name IN ('fn_salario_promedio', 'sp_actualizar_salario', 'v_empleados_alto_salario');

-- MÉTODO 1: Eliminar la tabla subyacente
DROP TABLE test_empleados;
GO
-- Ahora la función, procedimiento y vista tienen dependencias rotas

-- MÉTODO 2: Recrear tabla sin columnas necesarias
CREATE TABLE test_empleados (
    id INT PRIMARY KEY,
    nombre NVARCHAR(100)
    -- Falta 'salario'
);
GO

-- MÉTODO 3: Renombrar columna
EXEC sp_rename 'test_empleados.salario', 'sueldo', 'COLUMN';

