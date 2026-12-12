import { Alert } from './alert';

export function FormError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <Alert variant="destructive" role="alert">
      {error}
    </Alert>
  );
}
