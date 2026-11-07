import type { NextConfig } from 'next';

// pdfkit (lo usa @react-pdf/renderer) carga sus fuentes estándar con
// `require('#standard-fonts/…')`, que el rastreo de archivos de Next no sigue: en
// Vercel la función de cada PDF se empacaba sin ellas y respondía 500 vacío. Se
// agregan a mano a las rutas que generan PDF. El primer glob es la carpeta de pnpm
// y el segundo la de un node_modules plano.
const PDF_FONTS = [
  './node_modules/.pnpm/pdfkit@*/node_modules/pdfkit/js/standard-fonts/**/*',
  './node_modules/pdfkit/js/standard-fonts/**/*',
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  typedRoutes: true,
  // La llave se compara con el nombre de la ruta: `*` en lugar de `[id]`, que en un
  // glob sería un conjunto de caracteres.
  outputFileTracingIncludes: {
    '/api/quotes/*/pdf': PDF_FONTS,
    '/api/deliveries/*/receipt': PDF_FONTS,
  },
  experimental: {
    // El "segment explorer" de los devtools de Next corrompe el manifest tras
    // varios ciclos de HMR en dev (webpack) y tira 500. Apagado desde el origen.
    devtoolSegmentExplorer: false,
    // El PDF y el XML de una factura viajan en el FormData de la acción
    // (lib/invoices/actions.ts): hasta 2.5 MB + 1 MB. Vercel topa en 4.5 MB.
    serverActions: { bodySizeLimit: '4mb' },
  },
};

export default nextConfig;
