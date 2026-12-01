import type { DatabaseSchemaName, ServiceName, UserRole } from '@cinema/shared-types';

export interface AuthenticatedUser {
  id: string;
  email?: string;
  roles: UserRole[];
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
