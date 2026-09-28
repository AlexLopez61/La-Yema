import type { Metadata } from 'next';
// Paquete oficial de Vercel: glifos completos + font-feature-settings (la
// versión de Google Fonts es un subset recortado). Define --font-geist-sans.
import { GeistSans } from 'geist/font/sans';
// Geist Mono para códigos, folios y cifras font-mono (define --font-geist-mono);
// sin esto el fallback en Windows es Consolas, mucho menos legible.
import { GeistMono } from 'geist/font/mono';
// Fraunces: solo la marca (logotipo «La Yema» 22/600 y el saludo del Inicio
// 30/500). Viene con Next (`next/font/google`, se descarga al compilar) y
// define --font-fraunces, que `@theme` expone como `font-display`.
import { Fraunces } from 'next/font/google';
import { ThemeProvider } from '@/components/shared/ThemeProvider';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/sonner';
import './globals.css';

const fraunces = Fraunces({
  subsets: ['latin'],
  weight: ['500', '600'],
  display: 'swap',
  variable: '--font-fraunces',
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
      className={`${GeistSans.variable} ${GeistMono.variable} ${fraunces.variable}`}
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
