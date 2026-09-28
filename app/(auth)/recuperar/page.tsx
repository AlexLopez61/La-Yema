import type { Metadata } from 'next';

import { RecoverForm } from './RecoverForm';

export const metadata: Metadata = { title: 'Recuperar contraseña' };

/**
 * Pide el correo y manda el enlace de recuperación. Pública: el middleware la
 * deja pasar sin sesión (`PUBLIC_PREFIXES`).
 */
export default function RecoverPage() {
  return <RecoverForm />;
}
