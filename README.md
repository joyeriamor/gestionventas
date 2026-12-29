# Gestión de Promotoras | Joyería Amor

Portal independiente de Administración y promotoras, publicado mediante GitHub Pages. El portal usa el proyecto JOYERIA AMOR ADMINISTRACION; las tablas `promo_*` son independientes y no tienen acceso directo desde los clientes. El administrador entra con su usuario de Administración. Las promotoras se registran y requieren autorización.

La sincronización consulta SICAR Cobranza con la cuenta administradora de Cobranza, por intervalo de fechas, sin modificar ese proyecto. Los folios deben vincularse explícitamente; los niveles requieren metas configuradas. Se conservan folios anteriores si no aparecen en una sincronización. Importe neto: monto_neto de cobranzas, cero si no está registrado. Importe bruto: monto de ventas. Cancelaciones y devoluciones completas no cuentan. Los regalos permiten una solicitud por promotora y regalo; rechazos devuelven stock.

No hay claves privadas en este repositorio. La función utiliza el secreto de servicio disponible en el entorno de Supabase. Verificar reglas, permisos y una sincronización real antes de abrir el registro al público.
