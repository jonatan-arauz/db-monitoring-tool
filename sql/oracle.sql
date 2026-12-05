-- Consultas que usa el backend (back/src/services/OracleService.ts).
-- Conectarse con el usuario de monitoreo; los permisos necesarios están en el README.

-- Resource monitor ======================================================================================================================================
-- CPU USAGE ==============================================================
-- Uso de CPU del servidor calculado por Oracle sobre la ventana más corta (15 s o 60 s).
-- Requiere: GRANT SELECT ON v_$sysmetric (sobre v$sysmetric da ORA-02030).
SELECT ROUND(value, 2) AS cpu_usage
FROM v$sysmetric
WHERE metric_name = 'Host CPU Utilization (%)'
ORDER BY intsize_csec
FETCH FIRST 1 ROW ONLY;

-- Respaldo si no hay permiso sobre v$sysmetric: promedio desde el arranque de la instancia
SELECT ROUND(busy.value / NULLIF(busy.value + idle.value, 0) * 100, 2) AS cpu_usage
FROM v$osstat busy, v$osstat idle
WHERE busy.stat_name = 'BUSY_TIME' AND idle.stat_name = 'IDLE_TIME';

-- Nota: (parse time cpu / CPU used by this session) de V$SYSSTAT NO es el uso del CPU,
-- es la fracción del CPU que se gasta analizando SQL. Por eso se dejó de usar.


-- RAM USAGE ==============================================================
-- Memoria física del servidor en uso
SELECT ROUND((tot.value - free.value) / tot.value * 100, 2) AS memory_usage
FROM v$osstat tot, v$osstat free
WHERE tot.stat_name = 'PHYSICAL_MEMORY_BYTES' AND free.stat_name = 'FREE_MEMORY_BYTES';

-- Referencia: porcentaje libre de la SGA
SELECT
    ROUND((1 - (
        (SELECT SUM(bytes) FROM v$sgastat WHERE name = 'free memory') /
        (SELECT SUM(bytes) FROM v$sgastat)
        )) * 100, 2) as sga_usage
FROM DUAL;


-- Tablespace usage (disk) ================================================
-- LEFT JOIN: un tablespace lleno no tiene filas en dba_free_space y con JOIN normal desaparece
SELECT
  df.tablespace_name AS name,
  ROUND(df.total_mb, 2) AS total_mb,
  ROUND(df.total_mb - NVL(fs.free_mb, 0), 2) AS used_mb,
  ROUND(NVL(fs.free_mb, 0), 2) AS free_mb,
  ROUND((df.total_mb - NVL(fs.free_mb, 0)) / df.total_mb * 100, 2) AS percent_used
FROM (
  SELECT tablespace_name, SUM(bytes) / 1024 / 1024 AS total_mb
  FROM dba_data_files
  GROUP BY tablespace_name
) df
LEFT JOIN (
  SELECT tablespace_name, SUM(bytes) / 1024 / 1024 AS free_mb
  FROM dba_free_space
  GROUP BY tablespace_name
) fs ON df.tablespace_name = fs.tablespace_name
ORDER BY percent_used DESC;


-- GENERAR CARGA ==============================================================
-- ============================================
-- SCRIPT 1: Generar carga de CPU (Oracle)
-- ============================================
-- Ejecutar en SQL*Plus o SQL Developer

SET SERVEROUTPUT ON;

DECLARE
    v_result NUMBER := 0;
    v_counter NUMBER := 0;
BEGIN
    -- Loop que consume CPU
    WHILE v_counter < 1000000 LOOP
        v_result := v_result + POWER(v_counter, 2);
        v_counter := v_counter + 1;
    END LOOP;
    
    DBMS_OUTPUT.PUT_LINE('CPU Test Completed. Result: ' || v_result);
END;
/

-- ============================================
-- SCRIPT 2: Generar carga de Memoria (Oracle)
-- ============================================
-- Crear tabla temporal grande
CREATE GLOBAL TEMPORARY TABLE temp_large_data (
    id NUMBER,
    data VARCHAR2(4000)
) ON COMMIT PRESERVE ROWS;

-- Insertar muchos datos
BEGIN
    FOR i IN 1..50000 LOOP
        INSERT INTO temp_large_data (id, data)
        VALUES (i, RPAD('X', 4000, 'X'));
        
        -- Commit cada 1000 registros
        IF MOD(i, 1000) = 0 THEN
            COMMIT;
        END IF;
    END LOOP;
    COMMIT;
END;
/

SELECT COUNT(*) FROM temp_large_data;

-- ============================================
-- SCRIPT 3: Crear tabla de prueba y generar queries costosas
-- ============================================
-- Limpiar si existe
BEGIN
    EXECUTE IMMEDIATE 'DROP TABLE test_load PURGE';
EXCEPTION
    WHEN OTHERS THEN NULL;
END;
/

-- Crear tabla
CREATE TABLE test_load (
    id NUMBER PRIMARY KEY,
    name VARCHAR2(100),
    value NUMBER,
    description VARCHAR2(4000)
);

-- Insertar datos
BEGIN
    FOR i IN 1..10000 LOOP
        INSERT INTO test_load (id, name, value, description)
        VALUES (
            i,
            'Name_' || i,
            DBMS_RANDOM.VALUE(1, 1000),
            RPAD('Data', 1000, ' ' || i)
        );
        
        IF MOD(i, 1000) = 0 THEN
            COMMIT;
        END IF;
    END LOOP;
    COMMIT;
END;
/

-- Query costosa 1: CROSS JOIN
SELECT t1.id, t1.name, t2.value
FROM test_load t1
CROSS JOIN test_load t2
WHERE t1.value > 500
AND ROWNUM < 1000;

-- Query costosa 2: Ordenamiento
SELECT *
FROM test_load
ORDER BY description, name;

-- Query costosa 3: Agregaciones
SELECT 
    value,
    COUNT(*) as count,
    AVG(LENGTH(description)) as avg_length
FROM test_load
GROUP BY value
ORDER BY count DESC;

-- ============================================
-- SCRIPT 4: Queries en loop (ejecutar varias veces en paralelo)
-- ============================================
BEGIN
    FOR i IN 1..100 LOOP
        FOR rec IN (
            SELECT t1.id, t1.name, t2.value
            FROM test_load t1,
            (
                SELECT value
                FROM test_load
                WHERE ROWNUM <= 10
                ORDER BY value DESC
            ) t2
            WHERE t1.value < t2.value
            AND ROWNUM <= 100
        ) LOOP
            NULL; -- Solo ejecutar
        END LOOP;
    END LOOP;
END;
/




-- =============================== TOP 5 QUERYS ==========================================================================================================
-- ============================================
-- QUERY 1: Ver TODAS las queries ordenadas por CPU
-- ============================================
SELECT 
    ROWNUM as ranking,
    SUBSTR(sql_text, 1, 100) as query_text,
    executions as execution_count,
    cpu_time as total_cpu_time,
    ROUND(cpu_time / NULLIF(executions, 0), 2) as avg_cpu_time,
    elapsed_time as total_elapsed_time
FROM (
    SELECT 
        sql_text,
        executions,
        cpu_time,
        elapsed_time
    FROM v$sql
    WHERE executions > 0
    ORDER BY cpu_time DESC
)
WHERE ROWNUM <= 20; -- Ver Top 20 para comparar

-- ============================================
-- QUERY 2: Comparar con el del backend
-- ============================================
SELECT * FROM (
    SELECT 
        sql_text as query_text,
        executions as execution_count,
        cpu_time as total_cpu_time,
        ROUND(cpu_time / NULLIF(executions, 0), 2) as avg_cpu_time,
        elapsed_time as total_elapsed_time
    FROM v$sql
    WHERE executions > 0
    ORDER BY cpu_time DESC
)
WHERE ROWNUM <= 5;

SELECT * FROM (
        SELECT 
          SUBSTR(sql_text, 1, 500) as query_text,
          executions as execution_count,
          cpu_time as total_cpu_time,
          ROUND(cpu_time / NULLIF(executions, 0), 2) as avg_cpu_time,
          elapsed_time as total_elapsed_time
        FROM v$sql
        WHERE executions > 0
          AND parsing_schema_name NOT IN ('SYS', 'SYSTEM', 'DBSNMP', 'SYSMAN')  
          AND command_type IN (2, 3, 6, 7)  
          AND sql_text NOT LIKE ('%v$sql%', '%v$osstat%', '%v$SYSSTAT%')  
        ORDER BY cpu_time DESC
      )
      WHERE ROWNUM <= 5;
      
-- Estas dos queries deben dar los MISMOS 5 registros

-- ============================================


-- PRUEBAS
BEGIN
    FOR i IN 1..100 LOOP
        FOR rec IN (
            SELECT COUNT(*), SUM(bytes), AVG(bytes)
            FROM dba_segments
            CROSS JOIN dba_objects
            WHERE ROWNUM < 1000
        ) LOOP
            NULL;
        END LOOP;
    END LOOP;
END;
/

-- Query MEDIANA (puede estar en Top 5)
SELECT COUNT(*), SUM(bytes)
FROM dba_segments
WHERE ROWNUM < 10000;

-- Query LIVIANA (NO debería estar en Top 5)
SELECT COUNT(*) FROM dual;



-- =============================== ULTIMO BACKUP =========================================================================================================
-- Query del backend 
SELECT *
FROM (
  SELECT 
    input_type as backup_type,
    start_time,
    end_time,
    ROUND(input_bytes / 1024 / 1024, 2) as backup_size_mb,
    status
  FROM v$rman_backup_job_details
  ORDER BY end_time DESC
)
WHERE ROWNUM = 1;

ALTER SESSION SET NLS_LANGUAGE= 'AMERICAN';
ALTER SESSION SET NLS_DATE_FORMAT = 'DD-MM-YYYY HH24:mi:ss';
ALTER SESSION SET TIME_ZONE = '-06:00';
SELECT DBTIMEZONE, SESSIONTIMEZONE FROM DUAL;
ALTER DATABASE SET TIME_ZONE = '-06:00';


--  forma moderna despues de oracle 12c
SELECT 
  input_type AS backup_type,
  start_time,
  end_time,
  TO_CHAR(start_time, 'DD-MON-YYYY HH24:MI:SS') as backup_date,
  ROUND(input_bytes / 1024 / 1024, 2) AS backup_size_mb,
  status
FROM v$rman_backup_job_details
ORDER BY end_time DESC
FETCH FIRST 4 ROWS ONLY;


-- Otras posibles opciones
SELECT 
  bs.set_stamp,
  bs.set_count,
  CASE 
    WHEN bs.backup_type = 'D' AND bs.incremental_level IS NULL THEN 'Full'
    WHEN bs.incremental_level = 0 THEN 'Incremental Level 0'
    WHEN bs.incremental_level = 1 THEN 'Incremental Level 1'
    ELSE 'Other'
  END AS backup_type,
  bs.start_time,
  bs.completion_time,
  ROUND(bp.bytes / 1024 / 1024, 2) AS backup_size_mb,
  bp.status
FROM v$backup_set bs
JOIN v$backup_piece bp 
  ON bs.set_stamp = bp.set_stamp 
 AND bs.set_count = bp.set_count
ORDER BY bs.completion_time DESC;


SELECT *
FROM (
  SELECT 
    d.name AS database_name,
    CASE 
      WHEN bs.incremental_level IS NULL THEN 'Full'
      WHEN bs.incremental_level = 0 THEN 'Level 0 (Full)'
      WHEN bs.incremental_level = 1 THEN 'Level 1 (Incremental)'
      ELSE 'Other'
    END AS backup_type,
    bp.start_time AS start_date,
    bp.completion_time AS end_date,
    ROUND(bp.bytes / 1024 / 1024, 2) AS backup_size_mb,
    bp.handle AS backup_piece
  FROM v$database d
  JOIN v$backup_set bs ON 1 = 1
  JOIN v$backup_piece bp ON bs.set_stamp = bp.set_stamp AND bs.set_count = bp.set_count
  WHERE bp.completion_time IS NOT NULL
  ORDER BY bp.completion_time DESC
)
WHERE ROWNUM <= 5;



SELECT *
FROM (
  SELECT 
    d.name AS database_name,
    CASE 
      WHEN j.input_type LIKE '%CONTROL%' THEN 'Controlfile/SPFILE'
      WHEN j.input_type LIKE '%ARCHIVE%' THEN 'Archivelog'
      WHEN j.input_type LIKE '%LEVEL 0%' THEN 'Level 0 (Full)'
      WHEN j.input_type LIKE '%LEVEL 1%' THEN 'Level 1 (Incremental)'
      ELSE 'Full'
    END AS backup_type,
    j.start_time AS start_date,
    j.end_time AS end_date,
    ROUND(j.input_bytes / 1024 / 1024, 2) AS backup_size_mb,
    j.status,
    j.output_device_type,
    j.output_bytes_display AS output_size,
    j.elapsed_seconds,
    j.compression_ratio
  FROM v$database d
  JOIN v$rman_backup_job_details j ON 1 = 1
  WHERE j.status IS NOT NULL
  ORDER BY j.end_time DESC
)
WHERE ROWNUM <= 5;

SELECT 
  bs.set_stamp,
  bs.set_count,
  bs.backup_type,
  bs.start_time,
  bs.completion_time,
  ROUND(bp.bytes / 1024 / 1024, 2) AS backup_size_mb,
  bp.status
FROM v$backup_set bs
JOIN v$backup_piece bp ON bs.set_stamp = bp.set_stamp AND bs.set_count = bp.set_count
ORDER BY bs.completion_time DESC;





  -- Verificar vistas de backup disponibles
SELECT table_name 
FROM dict 
WHERE table_name LIKE '%BACKUP%' 
   OR table_name LIKE '%RMAN%'
ORDER BY table_name;

-- Ver estructura de V$BACKUP_SET
DESC V$BACKUP_SET;

-- Ver estructura de V$BACKUP_PIECE  
DESC V$BACKUP_PIECE;

-- Ver estructura de V$RMAN_BACKUP_JOB_DETAILS
DESC V$RMAN_BACKUP_JOB_DETAILS;

SELECT *
FROM (
  SELECT 
    bs.db_name as database_name,
    CASE 
      WHEN bs.incremental_level = 0 THEN 'Full Backup'
      WHEN bs.incremental_level = 1 THEN 'Incremental Level 1'
      ELSE 'Incremental Level ' || bs.incremental_level
    END as backup_type,
    bs.incremental_level as backup_level,
    TO_CHAR(bs.completion_time, 'DD-MON-YYYY HH24:MI:SS') as backup_date,
    ROUND(bs.bytes / 1024 / 1024, 2) as backup_size_mb,
    bp.tag as backup_tag,
    bp.status as piece_status,
    'COMPLETED' as job_status
  FROM v$backup_set bs
  JOIN v$backup_piece bp ON bs.set_stamp = bp.set_stamp 
                         AND bs.set_count = bp.set_count
  WHERE bp.status = 'A'  -- A = Available
    AND bp.deleted = 'NO'
  ORDER BY bs.completion_time DESC
)
WHERE ROWNUM = 1;


-- ============================================


-- PRUEBAS 
sqlplus / as sysdba
conn / as sysdba
 
ARCHIVE LOG LIST;
SHUTDOWN IMMEDIATE;
conn / as sysdba

STARTUP MOUNT;
ALTER DATABASE ARCHIVELOG;
ARCHIVE LOG LIST;

ALTER DATABASE OPEN;



-- Ejecutar en terminal
rman target /

# Backup completo de toda la base
BACKUP DATABASE TAG='FULL_TEST_01';

# Backup incremental level 0 
BACKUP INCREMENTAL LEVEL 0 DATABASE TAG='BASE_01';

# Incremental level 1
BACKUP INCREMENTAL LEVEL 1 DATABASE TAG='INCR_TEST_02';

# ver backups
LIST BACKUP SUMMARY;

# borrar backups
DELETE NOPROMPT BACKUP;
# borrar archuiivelogs y copias ant
DELETE NOPROMPT OBSOLETE;



-- =============================== Mantenimiento  =========================================================================================================
-- Query del backend
SELECT 
  object_name,
  object_type,
  owner,
  status
FROM dba_objects
WHERE status = 'INVALID'
AND owner NOT IN ('SYS', 'SYSTEM')
ORDER BY object_type, object_name;

-- alternativa
SELECT 
    object_name,
    object_type,
    status,
    created,
    last_ddl_time
FROM user_objects
WHERE status = 'INVALID'
ORDER BY object_type, object_name;



-- Crear una tabla base
CREATE TABLE test_empleados (
    id NUMBER PRIMARY KEY,
    nombre VARCHAR2(100),
    salario NUMBER
);

-- Crear una función que usa la tabla
CREATE OR REPLACE FUNCTION get_salario_promedio
RETURN NUMBER
IS
    v_promedio NUMBER;
BEGIN
    SELECT AVG(salario) INTO v_promedio FROM test_empleados;
    RETURN v_promedio;
END;
/

-- Crear un procedimiento que usa la tabla
CREATE OR REPLACE PROCEDURE actualizar_salario(
    p_id IN NUMBER,
    p_nuevo_salario IN NUMBER
)
IS
BEGIN
    UPDATE test_empleados 
    SET salario = p_nuevo_salario 
    WHERE id = p_id;
    COMMIT;
END;
/

-- Crear una vista
CREATE OR REPLACE VIEW v_empleados_alto_salario AS
SELECT * FROM test_empleados WHERE salario > 50000;

-- Verificar que todo está válido
SELECT object_name, object_type, status 
FROM user_objects 
WHERE object_name IN ('GET_SALARIO_PROMEDIO', 'ACTUALIZAR_SALARIO', 'V_EMPLEADOS_ALTO_SALARIO');

-- HACER QUE FALLE A PROPOSITO =================================

-- MÉTODO 1: Modificar la tabla subyacente (esto invalida dependencias)
ALTER TABLE test_empleados ADD (departamento VARCHAR2(50));

-- O eliminar una columna que se usa
ALTER TABLE test_empleados DROP COLUMN salario;

-- MÉTODO 2: Compilar código con errores
CREATE OR REPLACE FUNCTION get_salario_promedio
RETURN NUMBER
IS
    v_promedio NUMBER;
BEGIN
    -- Referenciar columna que ya no existe
    SELECT AVG(columna_inexistente) INTO v_promedio FROM test_empleados;
    RETURN v_promedio;
END;
/

-- MÉTODO 3: Eliminar tabla y recrearla con estructura diferente
DROP TABLE test_empleados CASCADE CONSTRAINTS;

CREATE TABLE test_empleados (
    id NUMBER PRIMARY KEY,
    nombre VARCHAR2(100)
    -- Falta la columna 'salario' que usan los objetos
);