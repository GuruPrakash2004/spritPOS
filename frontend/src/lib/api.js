/**
 * Backend client: the only file that talks to the backend. Its parts are in lib/api-sections/ (core.js:
 * sessions and request(); endpoints-*.js: one group per router). Import every name from here.
 */
export * from './api-sections/core';
export * from './api-sections/endpoints-sign-in-masters';
export * from './api-sections/endpoints-documents-reports';
export * from './api-sections/endpoints-settings-admin';
