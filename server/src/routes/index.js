import healthRoutes from './health.routes.js';
import authRoutes from './auth.routes.js';
import orgRoutes from './org.routes.js';
import inviteRoutes from './invite.routes.js';
import memberRoutes from './member.routes.js';

// The ONE list of everything the API serves.
// The route-safety tests read this list, so a router that is not listed here is not checked by them.
export const mounts = [
  { path: '/api/health', router: healthRoutes },
  { path: '/api/auth', router: authRoutes },
  { path: '/api/orgs', router: orgRoutes },
  { path: '/api/invites', router: inviteRoutes },
  { path: '/api/members', router: memberRoutes },
];
