import type { AccessUser } from '../common/access';

/** User yang menempel di request setelah sesi valid. */
export interface SessionUser extends AccessUser {
  username: string;
  name: string;
  mustChangePassword: boolean;
  homeBranchId: string | null;
  sessionId: string;
}
