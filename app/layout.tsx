import type { Metadata } from 'next';
// Fuentes de la marca Doña Huevos (docs/design/marca-dona-huevos.md §3), las
// tres con licencia SIL OFL. Vienen con Next (`next/font/google`, se descargan
// al compilar) y definen las variables que `@theme` expone como `font-sans`,
// `font-display` y `font-voz`. El subset `latin` trae ñ, acentos, ü, ¿ y ¡.
import { Bricolage_Grotesque, Instrument_Sans, Instrument_Serif } from 'next/font/google';
import { ThemeProvider } from '@/components/shared/ThemeProvider';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/sonner';
import './globals.css';

// Texto de interfaz. Fuente variable: cubre 400, 600 y 700 (no se usa 500).
const instrumentSans = Instrument_Sans({
  subsets: ['latin'],
  variable: '--font-instrument-sans',
  display: 'swap',
});

// H1 de PageHeader y cifras de KPI. El manual solo usa ExtraBold.
const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: '800',
  variable: '--font-bricolage',
  display: 'swap',
});

// La voz de la doña: frases cortas en estados vacíos y 404.
const instrumentSerif = Instrument_Serif({
  subsets: ['latin'],
  weight: '400',
  style: 'italic',
  variable: '--font-instrument-serif',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'LA YEMA', template: '%s · LA YEMA' },
  description:
    'Sistema administrativo LA YEMA: ventas, cotizaciones, clientes, inventario, cobranza y caja.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="es"
      className={`${instrumentSans.variable} ${bricolage.variable} ${instrumentSerif.variable}`}
      suppressHydrationWarning
    >
      <body className="antialiased">
        <ThemeProvider>
          <TooltipProvider delayDuration={200}>{children}</TooltipProvider>
          {/* En celular los avisos flotan sobre las barras fijas de abajo (MobileTabBar, nota de venta, Mi ruta). */}
          <Toaster position="bottom-right" mobileOffset={{ bottom: 96 }} />
        </ThemeProvider>
      </body>
    </html>
  );
}
