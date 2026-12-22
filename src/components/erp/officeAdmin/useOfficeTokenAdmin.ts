import { useEffect, useState } from 'react';
import { onIdTokenChanged } from 'firebase/auth';
import { auth } from '../../../lib/firebase';
import { tokenIsAdmin } from '../../../utils/officeAccess';

/** Token đăng nhập có quyền quản trị không. null: chưa đọc xong. */
export function useOfficeTokenAdmin(): boolean | null {
  const [value, setValue] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    const stop = onIdTokenChanged(auth, (user) => {
      if (!user) {
        setValue(false);
        return;
      }
      user.getIdTokenResult()
        .then((token) => { if (live) setValue(tokenIsAdmin(token.claims as Record<string, unknown>)); })
        .catch(() => { if (live) setValue(false); });
    });
    return () => { live = false; stop(); };
  }, []);
  return value;
}
