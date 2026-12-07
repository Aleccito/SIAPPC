-- Atención de alertas (Ingeniería de Sistemas II, Sprint 3, defectos DEF-I-04 y DEF-I-06).
--
-- Hasta ahora atender una alerta solo quedaba en el navegador: al recargar
-- volvía a aparecer y no quedaba constancia de quién respondió. Esta migración
-- agrega los estados que salen de la atención y la tabla donde se guarda.

-- Estados nuevos de la alerta. Se agregan al final para no reordenar el ENUM
-- (MariaDB guarda el índice; reordenar cambiaría el significado de las filas).
ALTER TABLE `alerta`
  MODIFY `estado` ENUM('abierta', 'reconocida', 'resuelta', 'escalada', 'descartada', 'vencida') NOT NULL DEFAULT 'abierta';

CREATE TABLE `alerta_atencion` (
  `atencion_id`   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `alerta_id`     BIGINT UNSIGNED NOT NULL,
  `usuario_id`    INT UNSIGNED NOT NULL,
  `clasificacion` ENUM('verdadera', 'falsa_alarma', 'artefacto', 'escalada') NOT NULL,
  `accion`        VARCHAR(500) NOT NULL,
  `notas`         VARCHAR(500) NULL,
  `fecha_hora`    DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  INDEX `ix_atencion_alerta`(`alerta_id`),
  INDEX `ix_atencion_usuario_fecha`(`usuario_id`, `fecha_hora`),
  PRIMARY KEY (`atencion_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `alerta_atencion`
  ADD CONSTRAINT `fk_atencion_alerta` FOREIGN KEY (`alerta_id`) REFERENCES `alerta`(`alerta_id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `alerta_atencion`
  ADD CONSTRAINT `fk_atencion_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuario`(`usuario_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- El médico atiende alertas: necesita «editar» en el módulo de alertas, que
-- hasta ahora solo tenían enfermería y administración.
UPDATE `rol_permiso` rp
  JOIN `rol` r ON r.rol_id = rp.rol_id
  JOIN `permiso` p ON p.permiso_id = rp.permiso_id
SET rp.puede_editar = TRUE
WHERE r.nombre = 'medico' AND p.modulo = 'alertas';
