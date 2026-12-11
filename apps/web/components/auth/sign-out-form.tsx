import { signOutAction } from '@/app/actions/auth';
import { Button } from '@/components/ui/button';

/** Sign-out is a server action, so the session cookie is cleared on the server. */
export function SignOutForm() {
  return (
    <form action={signOutAction}>
      <Button type="submit" variant="secondary">
        Sign out
      </Button>
    </form>
  );
}
