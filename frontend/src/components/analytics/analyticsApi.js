// The Analytical Dashboard's own API (backend/app/routers/analytics_api.py, at /analytics/api). It answers the app's Bearer sign-in, so these
// calls use the same request() as the rest of the app. Every call is a POST with the header the module insists on.
import { request } from '../../lib/api';

/** POST to a module route (for example 'transfer/state') and return its JSON answer. */
export function analyticsCall(route, args = {}) {
  return request(`/analytics/api/${route}`, { method: 'POST', headers: { 'X-MD-Request': '1' }, body: args });
}

/** The module's menu rights for the signed-in user: { Name, CanTransfer, IsAdmin }. */
export const analyticsMe = () => analyticsCall('me');
