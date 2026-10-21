/**
 * Traduce los códigos que lanzan las RPCs (`raise exception '<codigo>'`) y los
 * errores comunes de Postgres a mensajes en español para la UI.
 */

const RPC_MESSAGES: Record<string, string> = {
  not_authenticated: 'Tu sesión no es válida. Vuelve a iniciar sesión.',
  permission_denied: 'No tienes permiso para realizar esta acción.',
  hierarchy_violation: 'Solo puedes gestionar usuarios y roles de un nivel inferior al tuyo.',
  self_edit: 'No puedes editar tu propio usuario desde aquí.',
  user_not_found: 'El usuario no existe.',
  role_not_found: 'El rol no existe o está inactivo.',
  invalid_name: 'Escribe un nombre de al menos 2 caracteres.',
  role_name_taken: 'Ya existe un rol con ese nombre.',
  permission_unknown: 'Uno de los permisos seleccionados no existe.',
  permission_not_owned: 'Solo puedes asignar permisos que tú también tienes.',
  system_role: 'Los roles del sistema no se pueden desactivar.',
  role_in_use: 'Este rol tiene usuarios activos. Reasígnalos antes de desactivarlo.',
  last_admin: 'No se puede desactivar al último administrador activo.',
  system_category: 'Las categorías del sistema no se pueden desactivar.',
  folio_prefix_required: 'Falta el prefijo del folio.',
  product_name_taken: 'Ya existe un producto con ese nombre.',
  product_not_found: 'El producto no existe.',
  presentation_required: 'Agrega al menos una presentación.',
  one_default_presentation: 'Solo una presentación puede ser la predeterminada.',
  presentation_name_taken: 'Ya existe una presentación con ese nombre en este producto.',
  presentation_not_found: 'La presentación no existe.',
  default_required: 'Elige otra presentación como predeterminada antes de quitar esta.',
  default_presentation: 'La presentación predeterminada no se puede desactivar.',
  default_presentation_delete:
    'La predeterminada no se elimina: primero elige otra presentación como predeterminada.',
  invalid_factor: 'El factor debe ser mayor que cero.',
  supplier_not_found: 'El proveedor no existe.',
  warehouse_not_found: 'El almacén no existe o está inactivo.',
  warehouse_has_stock:
    'Este almacén todavía tiene existencia. Trasládala o ajústala a cero antes de desactivarlo.',
  same_warehouse: 'El almacén destino debe ser distinto del origen.',
  invalid_qty: 'La cantidad debe ser mayor que cero.',
  reason_required: 'Elige el motivo del ajuste.',
  insufficient_stock: 'No alcanza la existencia en ese almacén.',
  product_inactive: 'El producto está inactivo: reactívalo para darle entradas.',
  shrinkage_category_missing: 'Falta la categoría de egresos «Merma».',
  invalid_payload: 'Los datos de la operación no son válidos.',
  supplier_inactive: 'El proveedor está inactivo: reactívalo para registrarle compras.',
  invalid_payment_method: 'Elige la forma de pago.',
  invalid_date: 'La fecha no puede ser posterior a hoy.',
  lines_required: 'Agrega al menos una línea.',
  duplicate_line: 'Una presentación aparece en más de una línea.',
  invalid_price: 'El precio no puede ser negativo.',
  invalid_markup: 'El porcentaje de ganancia no puede ser negativo.',
  purchase_category_missing: 'Falta la categoría de egresos «Compra de huevo».',
  customer_not_found: 'El cliente no existe.',
  customer_inactive: 'El cliente está inactivo: reactívalo para cotizarle o venderle.',
  invalid_adjust_mode: 'Elige cómo se ajustan los precios.',
  invalid_valid_until: 'La vigencia no puede terminar antes de la fecha de la cotización.',
  invalid_discount: 'El descuento no es válido.',
  discount_exceeds_subtotal: 'El descuento global no puede ser mayor que el subtotal.',
  quote_not_found: 'La cotización no existe.',
  quote_not_open: 'Solo una cotización abierta (sin confirmar) se puede marcar como perdida.',
  quote_not_lost: 'Esta cotización no está marcada como perdida.',
  invalid_lost_reason: 'Elige por qué se perdió.',
  lost_notes_required: 'Cuenta qué pasó.',
  invalid_lost_notes: 'La nota admite hasta 300 caracteres.',
  quote_converted: 'Esta cotización ya se confirmó como venta y no se puede cambiar.',
  not_implemented: 'Esta función todavía no está disponible.',
  quote_expired:
    'Esta cotización ya venció. Edítala o duplícala para confirmarla con los precios de hoy.',
  sale_not_found: 'La venta no existe.',
  sale_cancelled: 'Esta venta está cancelada.',
  sale_already_paid: 'Esta venta ya está pagada.',
  cancel_reason_required: 'Explica por qué se cancela la venta.',
  invalid_total: 'El total de la venta debe ser mayor que cero.',
  invalid_amount: 'El monto debe ser mayor que cero.',
  invalid_initial_payment: 'El anticipo no puede ser mayor que el total.',
  invalid_initial_method: 'Elige cómo se recibió el anticipo.',
  payment_exceeds_balance: 'El abono no puede ser mayor que el saldo.',
  credit_limit_exceeded: 'La venta rebasa el límite de crédito del cliente.',
  customer_overdue: 'El cliente tiene pagos atrasados.',
  credit_terms_exceeded: 'El vencimiento pasa de los días de crédito del cliente.',
  invalid_schedule: 'Revisa la fecha de vencimiento.',
  schedule_date_invalid: 'El vencimiento no puede ser antes de la venta.',
  schedule_total_mismatch:
    'La venta cambió mientras la veías: ábrela de nuevo e inténtalo otra vez.',
  sale_not_credit: 'Solo las ventas a crédito tienen vencimiento.',
  reschedule_reason_required: 'Explica por qué cambia el vencimiento.',
  vehicle_no_stock:
    'Las camionetas no guardan inventario: solo reparten lo ya vendido. Usa una bodega.',
  warehouse_not_sellable: 'Solo se vende desde una bodega.',
  vehicle_required: 'Elige la camioneta que entrega.',
  vehicle_not_found: 'La camioneta no existe o está inactiva.',
  invalid_delivery_date: 'La fecha de entrega no puede ser antes de la venta.',
  invalid_delivery_kind: 'Elige cómo se entrega.',
  sale_not_delivery: 'Esta venta se entregó en mostrador.',
  sale_already_delivered: 'Esta venta ya se entregó.',
  address_required: 'Escribe la dirección o pega el link de Maps.',
  address_not_found: 'Esa dirección ya no existe en el cliente.',
  invalid_address_label: 'Ponle a la dirección un nombre de hasta 60 caracteres.',
  invalid_location_source: 'No reconocemos cómo se obtuvo esa ubicación.',
  zone_not_found: 'La zona no existe.',
  invalid_postal_code: 'El código postal lleva 5 dígitos.',
  invalid_delivery_status: 'Ese estado de entrega no existe.',
  failed_reason_required: 'Elige por qué no se entregó.',
  failed_notes_required: 'Cuenta brevemente qué pasó.',
  invalid_proof_path: 'La foto o la firma no se guardaron bien. Vuelve a tomarlas.',
  delivery_signature_required:
    'Esta entrega necesita la firma de quien recibe: márcala desde Entregas.',
  delivery_photo_required: 'Esta entrega necesita una foto: márcala desde Entregas.',
  received_by_required: 'Escribe el nombre de quien recibe.',
  invalid_received_by: 'El nombre de quien recibe es muy largo (máximo 120 caracteres).',
  route_settled: 'Esta ruta ya se liquidó: registra el cobro desde Cuentas por cobrar.',
  route_not_today: 'Solo puede salir la ruta de hoy.',
  route_finished: 'Esta ruta ya terminó.',
  route_not_started: 'La ruta todavía no sale.',
  route_stop_in_progress:
    'Hay una entrega en camino: márcala como entregada o no entregada antes de terminar.',
  route_not_finished: 'La ruta se liquida cuando termina.',
  route_already_settled: 'Esta ruta ya se liquidó.',
  driver_not_found: 'El conductor no existe o está inactivo.',
  driver_taken: 'Ese conductor ya tiene asignada otra camioneta activa.',
  plates_taken: 'Ya hay otra camioneta con esas placas.',
  vehicle_name_taken: 'Ya existe un almacén o camioneta con ese nombre.',
  invalid_vehicle_year: 'Escribe un año entre 1950 y 2100.',
  vehicle_has_deliveries:
    'Esta camioneta tiene entregas pendientes: reprográmalas en otra antes de desactivarla.',
  income_category_missing: 'Falta una categoría de ingresos del sistema.',
  refund_method_required: 'Elige cómo se le regresa el dinero al cliente.',
  refund_reason_required: 'Explica por qué se regresa dinero al cliente.',
  refund_category_missing: 'Falta la categoría de egresos «Devolución a cliente».',
  refund_exceeds_paid: 'No se puede regresar más de lo que el cliente pagó.',
  invalid_concept: 'Escribe un concepto de al menos 2 caracteres.',
  category_not_found: 'La categoría no existe o está inactiva.',
  system_category_manual:
    'Esa categoría es del sistema: sus movimientos se generan solos desde ventas, compras e inventario.',
  entry_not_found: 'El movimiento no existe.',
  entry_not_manual:
    'Los movimientos automáticos se corrigen desde su origen (venta, compra o merma).',
  entry_voided: 'Este movimiento ya está anulado.',
  entry_in_closed_cut:
    'Este movimiento ya entró en un corte de caja cerrado: corrígelo con un movimiento contrario.',
  void_reason_required: 'Explica por qué se anula.',
  invalid_closing_date: 'El corte solo puede llevar la fecha de hoy o la de ayer.',
  closing_date_taken: 'Ya existe un corte con esa fecha o una posterior.',
  invalid_opening_cash: 'La caja inicial no puede ser negativa.',
  invalid_counted_cash: 'El efectivo contado no puede ser negativo.',
  quote_not_owned: 'Esta cotización la levantó otra persona: solo ella la puede cambiar.',
  quote_not_editable: 'Este pedido ya se confirmó o se canceló: ya no se puede cambiar.',
  delivery_kind_required: 'Elige cómo recibe el pedido: se lo lleva o a domicilio.',
  delivery_date_required: 'Elige el día de la entrega.',
  delivery_address_required: 'Elige o escribe la dirección de la entrega.',
  order_not_found: 'El pedido no existe.',
  invalid_customer_name: 'Escribe el nombre del negocio, de al menos 2 caracteres.',
  customer_type_not_found: 'El tipo de cliente no existe o está inactivo.',
  duplicate_phone: 'Ese teléfono ya es de otro cliente.',
};

type PgLikeError = { message?: string | null; code?: string | null; details?: string | null };

export function rpcErrorMessage(
  error: PgLikeError | null | undefined,
  fallback = 'No se pudo completar la operación. Inténtalo de nuevo.',
): string {
  if (!error) return fallback;
  const code = (error.message ?? '').trim();
  const known = RPC_MESSAGES[code];
  if (known) return known;
  if (error.code === '42501' || /row-level security/i.test(error.message ?? '')) {
    return RPC_MESSAGES.permission_denied!;
  }
  if (error.code === '23505') return 'Ya existe un registro con ese nombre.';
  if (error.code === '23503') return 'El registro está en uso y no se puede modificar así.';
  return fallback;
}
