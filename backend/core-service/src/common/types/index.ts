import type { DatabaseSchemaName, ServiceName } from '@cinema/shared-types';

export type RoleCode = 'customer' | 'staff' | 'manager' | 'admin';

export interface AuthenticatedUser {
  id: string;
  role: RoleCode;
  cinemaId?: string | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      requestId: string;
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
