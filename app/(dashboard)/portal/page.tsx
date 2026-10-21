import { redirect } from 'next/navigation';

/** El portal de vendedores abre en su directorio de clientes. */
export default function PortalPage() {
  redirect('/portal/clientes');
}
