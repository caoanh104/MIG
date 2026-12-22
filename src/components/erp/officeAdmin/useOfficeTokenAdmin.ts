import { useEffect, useState } from 'react';
import { onIdTokenChanged } from 'firebase/auth';
import { auth } from '../../../lib/firebase';
import { tokenIsAdmin } from '../../../utils/officeAccess';

/** Token đăng nhập có quyền quản trị không. null: chưa đọc xong. */
export function useOfficeTokenAdmin(): boolean | null {
  const [value, setValue] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    // Mỗi lần đọc một số thứ tự: kết quả của lần đọc cũ về muộn thì bỏ.
    let latest = 0;
    const stop = onIdTokenChanged(auth, (user) => {
      const turn = ++latest;
      const apply = (next: boolean) => { if (live && turn === latest) setValue(next); };
      if (!user) {
        apply(false);
        return;
      }
      user.getIdTokenResult()
        .then((token) => { apply(tokenIsAdmin(token.claims as Record<string, unknown>)); })
        .catch(() => apply(false));
    });
    return () => { live = false; stop(); };
  }, []);
  return value;
}
