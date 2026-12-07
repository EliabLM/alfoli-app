import { Alert } from './alert';

/** The message of a rejected form (what happened and what to do), or nothing. */
export function FormError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <Alert variant="destructive" role="alert">
      {error}
    </Alert>
  );
}
