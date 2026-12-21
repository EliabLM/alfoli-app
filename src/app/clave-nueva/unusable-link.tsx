import Link from 'next/link';
import { AccessFrame } from '@/components/access-frame';
import { Button } from '@/components/ui/button';

export function UnusableLink() {
  return (
    <AccessFrame title="Este enlace ya no sirve" text="Se usó, venció (dura una hora) o se pidió otro después. Pida uno nuevo con su correo.">
      <Button asChild size="lg" className="mt-6 w-full">
        <Link href="/olvide-mi-clave">Pedir otro enlace</Link>
      </Button>
      <Link href="/login" className="mt-6 self-center text-sm text-muted-foreground underline underline-offset-2">
        Volver al ingreso
      </Link>
    </AccessFrame>
  );
}
