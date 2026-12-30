# Gestión de ventas | Joyería Amor

Portal publicado en https://joyeriamor.github.io/gestionventas/. Gestión comercial de promotoras, ventas de SICAR y recompensas. El proyecto usa JOYERIA AMOR ADMINISTRACION; las tablas `promo_*` son independientes y no tienen acceso directo de clientes. El área de administración usa cuentas propias, sin permisos de RH. Las promotoras se registran y requieren autorización.

La sincronización consulta SICAR Cobranza con una cuenta administradora de Cobranza, por intervalo de fechas, sin modificar ese proyecto. Los folios se vinculan explícitamente; los niveles requieren metas configuradas. Se conservan folios anteriores si no aparecen en una sincronización. Importe neto: monto_neto de cobranzas, cero si no está registrado. Importe bruto: monto de ventas. Cancelaciones y devoluciones completas no cuentan. Los regalos permiten una solicitud por promotora y regalo; rechazos devuelven stock.

No se almacenan claves privadas ni contraseñas de usuarios en este repositorio. La función utiliza el secreto de servicio del entorno Supabase. Las cuentas administrativas se provisionan de forma privada, fuera de las migraciones versionadas.
