import type { DatabaseSchemaName, ServiceName, UserRole } from '@cinema/shared-types';

export type RoleCode = 'customer' | 'staff' | 'manager' | 'admin';

export interface AuthenticatedUser {
  id: string;
  email?: string;
  role?: RoleCode;
  roles?: UserRole[];
  cinemaId?: string | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      requestId: string;
      /** Set by the customer auth middleware (TV1/TV2); absent for guests. */
      user?: AuthenticatedUser;
    }
  }
}

export interface ModuleDescriptor {
  moduleName: string;
  owner: string;
  service: ServiceName;
  schema: DatabaseSchemaName;
}
