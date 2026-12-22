'use client';

import { Alert } from '@/components/ui/alert';
import { useInstalled, useIphone } from './install-state';
import { useNeedsConnection } from './offline-mode';

export function IphoneInstallNotice({ className }: { className?: string }) {
  const withoutNetwork = useNeedsConnection();
  const iphone = useIphone();
  const installed = useInstalled();
  if (!withoutNetwork || !iphone || installed) return null;
  return (
    <Alert variant="warning" className={className}>
      <strong className="font-semibold">Instale Alfolí para no perder lo sin enviar.</strong> En iPhone, Safari puede borrar lo que no ha enviado si no
      instala la app. Toque Compartir y luego «Agregar a inicio».
    </Alert>
  );
}
